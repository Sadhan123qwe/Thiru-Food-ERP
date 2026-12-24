import { Prisma } from "@/generated/prisma/client";
import { notFound } from "@/domain/errors";
import type { Tx } from "@/lib/db";

const TABLES = {
  purchase: ["purchases", "This purchase"],
  plan: ["production_plans", "This production plan"],
  order: ["production_orders", "This production order"],
  issue: ["material_issues", "This material issue"],
  report: ["production_reports", "This production report"],
  handover: ["sales_handovers", "This sales handover"],
  recipe: ["recipe_versions", "This recipe"],
  product: ["products", "This product"],
  team: ["production_teams", "This team"],
  batch: ["material_batches", "This batch"],
} as const;

/**
 * Locks a document until the transaction ends. Always lock before reading the
 * status, in the order plan → team → order → issue/report, to avoid deadlocks.
 */
export async function lock(tx: Tx, kind: keyof typeof TABLES, id: string): Promise<void> {
  const [table, label] = TABLES[kind];
  const rows = await tx.$queryRaw<unknown[]>`
    SELECT id FROM ${Prisma.raw(table)} WHERE id = ${id}::uuid FOR UPDATE`;
  if (rows.length === 0) throw notFound(label);
}
