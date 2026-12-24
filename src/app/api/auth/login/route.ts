import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { assertSameOrigin, clientIp, errorResponse, readJson } from "@/lib/http/route";
import { login, loginInput } from "@/modules/auth/service";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const input = loginInput.parse(await readJson(req));
    const { token, expiresAt, user } = await login(input, { ip: clientIp(req), userAgent: req.headers.get("user-agent") });
    const response = NextResponse.json({ data: user });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: env().COOKIE_SECURE === "true",
      path: "/",
      expires: expiresAt,
    });
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
