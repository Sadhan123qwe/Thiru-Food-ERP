import { createHash, randomBytes } from "node:crypto";
import { db, type Db } from "@/lib/db";
import type { Actor } from "./actor";

export { SESSION_COOKIE } from "./cookie";
export const SESSION_DAYS = 7;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createSession(
  client: Db,
  userId: string,
  meta: { ip?: string | null; userAgent?: string | null },
): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await client.session.create({
    data: {
      tokenHash: hashToken(token),
      userId,
      expiresAt,
      ipAddress: meta.ip ?? null,
      userAgent: meta.userAgent?.slice(0, 250) ?? null,
    },
  });
  return { token, expiresAt };
}

/** Resolves a cookie token. Inactive users and employees are refused immediately. */
export async function actorFromToken(token: string | undefined, ip?: string | null): Promise<Actor | null> {
  if (!token) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { include: { employee: { select: { status: true } } } } },
  });
  if (!session || session.expiresAt <= new Date()) return null;
  const { user } = session;
  if (!user.isActive) return null;
  if (user.role === "EMPLOYEE" && user.employee?.status !== "ACTIVE") return null;
  return {
    userId: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    employeeId: user.employeeId,
    ip: ip ?? null,
  };
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (token) await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function destroyOtherSessions(client: Db, userId: string, keepToken?: string): Promise<void> {
  await client.session.deleteMany({
    where: { userId, ...(keepToken ? { tokenHash: { not: hashToken(keepToken) } } : {}) },
  });
}
