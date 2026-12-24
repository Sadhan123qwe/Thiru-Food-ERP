import { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/lib/auth/actor";
import { requireOwner } from "@/lib/auth/actor";
import { db, type Db } from "@/lib/db";
import { dayRange } from "@/lib/dates";
import { pageArgs, type PageInput } from "@/lib/pagination";

const SECRET = /password|token|secret|hash/i;

function clean(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  const text = JSON.stringify(value, (key, inner) => (SECRET.test(key) ? undefined : inner));
  return text === undefined ? undefined : (JSON.parse(text) as Prisma.InputJsonValue);
}

/** Pass the transaction client, so the entry exists exactly when the change does. */
export async function writeAudit(
  client: Db,
  actor: Pick<Actor, "userId" | "ip"> | null,
  action: string,
  entityType: string,
  entityId: string | null,
  values: { old?: unknown; new?: unknown } = {},
): Promise<void> {
  await client.auditLog.create({
    data: {
      userId: actor?.userId ?? null,
      action,
      entityType,
      entityId,
      oldValues: clean(values.old),
      newValues: clean(values.new),
      ipAddress: actor?.ip ?? null,
    },
  });
}

export async function listAudit(
  actor: Actor,
  filters: PageInput & { entityType?: string; userId?: string; from?: string; to?: string } = {},
) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(filters);
  const where: Prisma.AuditLogWhereInput = {
    entityType: filters.entityType || undefined,
    userId: filters.userId,
    createdAt:
      filters.from || filters.to ? dayRange(filters.from ?? "2000-01-01", filters.to ?? "2999-12-31") : undefined,
  };
  const [rows, total] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { user: { select: { name: true } } } }),
    db.auditLog.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}
