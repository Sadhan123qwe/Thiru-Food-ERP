import { z } from "zod";
import { DomainError, conflict, invalid } from "@/domain/errors";
import type { Actor } from "@/lib/auth/actor";
import { burnPasswordCheck, hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroyOtherSessions } from "@/lib/auth/session";
import { db, inTransaction } from "@/lib/db";
import { requiredText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 5;

export const usernameField = z
  .string({ error: "Username is required." })
  .trim()
  .toLowerCase()
  .min(3, "The username needs at least 3 characters.")
  .max(60, "The username is too long.")
  .regex(/^[a-z0-9._@-]+$/, "Use letters, numbers, dots, dashes or an e-mail address.");

export const passwordField = z
  .string({ error: "Password is required." })
  .min(8, "The password needs at least 8 characters.")
  .refine((value) => Buffer.byteLength(value) <= 72, "The password is too long.");

export const ownerInput = z.object({ name: requiredText("Name", 100), username: usernameField, password: passwordField });
export const loginInput = z.object({
  username: z.string().trim().toLowerCase().min(1, "Enter your username.").max(60),
  password: z.string().min(1, "Enter your password.").max(200),
});
export const changePasswordInput = z.object({
  currentPassword: z.string().min(1, "Enter your current password.").max(200),
  newPassword: passwordField,
});

const badLogin = () => new DomainError("INVALID_LOGIN", "The username or password is not correct.", 401);

export async function login(
  input: z.output<typeof loginInput>,
  meta: { ip?: string | null; userAgent?: string | null } = {},
) {
  const user = await db.user.findUnique({ where: { username: input.username }, include: { employee: true } });
  if (!user) {
    await burnPasswordCheck(input.password);
    throw badLogin();
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new DomainError("TOO_MANY_ATTEMPTS", "Too many wrong attempts. Please wait a few minutes and try again.", 429);
  }
  if (!(await verifyPassword(input.password, user.passwordHash))) {
    // Counted atomically, so parallel guesses cannot slip past the limit.
    const { failedLoginAttempts } = await db.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: { increment: 1 } },
    });
    if (failedLoginAttempts >= MAX_ATTEMPTS) {
      await db.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) },
      });
      await writeAudit(db, { userId: user.id, ip: meta.ip }, "LOGIN_LOCKED", "User", user.id);
    }
    throw badLogin();
  }
  if (!user.isActive || (user.role === "EMPLOYEE" && user.employee?.status !== "ACTIVE")) {
    throw new DomainError("ACCOUNT_INACTIVE", "This account is not active. Please speak to the owner.", 403);
  }

  return inTransaction(async (tx) => {
    await tx.session.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } });
    const session = await createSession(tx, user.id, meta);
    await tx.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    await writeAudit(tx, { userId: user.id, ip: meta.ip }, "LOGIN", "User", user.id);
    return { ...session, user: { id: user.id, name: user.name, username: user.username, role: user.role } };
  });
}

export async function hasOwner(): Promise<boolean> {
  return (await db.user.count({ where: { role: "OWNER" } })) > 0;
}

/** Only called from the setup script; there is no public sign-up. */
export async function createOwner(input: z.output<typeof ownerInput>) {
  const passwordHash = await hashPassword(input.password);
  return inTransaction(async (tx) => {
    if ((await tx.user.count({ where: { role: "OWNER" } })) > 0) {
      throw conflict("OWNER_EXISTS", "An owner account already exists.");
    }
    const user = await tx.user.create({
      data: { name: input.name, username: input.username, passwordHash, role: "OWNER" },
    });
    await writeAudit(tx, { userId: user.id }, "OWNER_CREATED", "User", user.id, { new: { username: user.username } });
    return { id: user.id, username: user.username };
  });
}

/** For a forgotten owner password. Only the script on the server calls it; it has no endpoint. */
export async function resetOwnerPassword(password: string) {
  const passwordHash = await hashPassword(password);
  return inTransaction(async (tx) => {
    const user = await tx.user.findFirst({ where: { role: "OWNER" }, orderBy: { createdAt: "asc" } });
    if (!user) throw new DomainError("NOT_FOUND", "There is no owner account yet.", 404);
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, isActive: true, failedLoginAttempts: 0, lockedUntil: null } });
    await tx.session.deleteMany({ where: { userId: user.id } });
    await writeAudit(tx, { userId: user.id }, "OWNER_PASSWORD_RESET", "User", user.id);
    return { username: user.username };
  });
}

export async function changePassword(actor: Actor, input: z.output<typeof changePasswordInput>, currentToken?: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.userId } });
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw invalid("WRONG_PASSWORD", "The current password is not correct.");
  }
  const passwordHash = await hashPassword(input.newPassword);
  await inTransaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await destroyOtherSessions(tx, user.id, currentToken);
    await writeAudit(tx, actor, "PASSWORD_CHANGED", "User", user.id);
  });
}
