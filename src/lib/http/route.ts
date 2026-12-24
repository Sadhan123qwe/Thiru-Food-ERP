import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { DomainError, forbidden, notFound } from "@/domain/errors";
import { requireOwner, unauthenticated, type Actor } from "@/lib/auth/actor";
import { SESSION_COOKIE, actorFromToken } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { databaseError } from "./database-error";

/** Next.js leaves `params` out for routes without a path parameter. */
type Context = { params?: Promise<Record<string, string | string[] | undefined>> };

interface Options<B extends z.ZodType, Q extends z.ZodType> {
  body?: B;
  query?: Q;
  /** OWNER rejects employees before the service runs; services check again themselves. */
  role?: "OWNER" | "ANY";
  status?: number;
}

interface Args<B, Q> {
  actor: Actor;
  body: B;
  query: Q;
  /** Validated path id; empty when the route has none. */
  id: string;
  params: Record<string, string | string[] | undefined>;
  req: NextRequest;
}

export function clientIp(req: NextRequest): string | null {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

/** Browsers always send Origin on cross-site writes, so a mismatch means a forged request. */
export function assertSameOrigin(req: NextRequest): void {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) {
    const site = req.headers.get("sec-fetch-site");
    if (site && site !== "same-origin" && site !== "none") throw forbidden("Cross-site requests are not allowed.");
    return;
  }
  const allowed = new Set([req.headers.get("host"), req.headers.get("x-forwarded-host")]);
  const appUrl = env().APP_URL;
  if (appUrl && URL.canParse(appUrl)) allowed.add(new URL(appUrl).host);
  if (!URL.canParse(origin) || !allowed.has(new URL(origin).host)) {
    throw forbidden("Cross-site requests are not allowed.");
  }
}

export async function readJson(req: NextRequest): Promise<unknown> {
  const text = await req.text();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new DomainError("INVALID_JSON", "The request could not be read.", 400);
  }
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof z.ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) fields[issue.path.join(".") || "form"] ??= issue.message;
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Please check the highlighted fields.", fields } },
      { status: 400 },
    );
  }
  const known = error instanceof DomainError ? error : databaseError(error);
  if (known) {
    return NextResponse.json(
      { error: { code: known.code, message: known.message, details: known.details } },
      { status: known.status },
    );
  }
  const reference = randomUUID().slice(0, 8);
  console.error(`[error ${reference}]`, error);
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: `Something went wrong. Nothing was saved. Reference: ${reference}` } },
    { status: 500 },
  );
}

/** Wraps a route: origin check, session, role, validation, JSON envelope and error mapping. */
export function route<B extends z.ZodType = z.ZodUnknown, Q extends z.ZodType = z.ZodUnknown>(
  options: Options<B, Q>,
  run: (args: Args<z.output<B>, z.output<Q>>) => Promise<unknown>,
) {
  return async (req: NextRequest, context: Context): Promise<Response> => {
    try {
      assertSameOrigin(req);
      const actor = await actorFromToken(req.cookies.get(SESSION_COOKIE)?.value, clientIp(req));
      if (!actor) throw unauthenticated();
      if (options.role !== "ANY") requireOwner(actor);

      const params = (await context.params) ?? {};
      const rawId = params.id ?? params.productId;
      if (rawId !== undefined && !z.uuid().safeParse(rawId).success) throw notFound("This record");

      const query = options.query
        ? options.query.parse(Object.fromEntries(req.nextUrl.searchParams))
        : undefined;
      const body = options.body ? options.body.parse(await readJson(req)) : undefined;

      const result = await run({
        actor,
        body: body as z.output<B>,
        query: query as z.output<Q>,
        id: typeof rawId === "string" ? rawId : "",
        params,
        req,
      });
      if (result instanceof Response) return result;
      return NextResponse.json({ data: result ?? null }, { status: options.status ?? 200 });
    } catch (error) {
      return errorResponse(error);
    }
  };
}
