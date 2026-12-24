import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { dateString } from "@/lib/dates";
import { db } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import { dateFilter, idFilter, pageQuery } from "@/lib/validation";
import { reportDefinition } from "./definitions";

export const reportQuery = z.object({
  ...pageQuery,
  from: dateFilter,
  to: dateFilter,
  productId: idFilter,
  employeeId: idFilter,
  materialId: idFilter,
  status: z.string().max(40).regex(/^[A-Z_]+$/).optional().catch(undefined),
  format: z.enum(["json", "csv", "xlsx"]).catch("json"),
});

export type ReportRow = Record<string, string | number | null>;
const EXPORT_LIMIT = 50_000;

function normalise(row: Record<string, unknown>): ReportRow {
  return Object.fromEntries(
    Object.entries(row)
      .filter(([key]) => key !== "sort")
      .map(([key, value]) => [key, value instanceof Date ? dateString(value) : (value as string | number | null)]),
  );
}

/** Filtering, sorting, paging and totals all happen in the database. */
export async function runReport(actor: Actor, slug: string, query: Partial<z.output<typeof reportQuery>>, all = false) {
  requireOwner(actor);
  const definition = reportDefinition(slug);
  if (!definition) throw notFound("This report");
  const { page, pageSize, skip, take } = pageArgs({ page: query.page, pageSize: query.pageSize ?? 50 });
  const status = query.status && definition.statuses?.includes(query.status) ? query.status : undefined;
  const source = definition.sql({ ...query, status });
  const summed = definition.columns.filter((column) => column.total);
  const sums = summed.map((column) => Prisma.raw(`, COALESCE(SUM(t."${column.key}"::numeric), 0)::text AS "${column.key}"`));
  const order = Prisma.raw(definition.orderBy);

  const [rows, totals] = await Promise.all([
    db.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM (${source}) t ORDER BY ${order} LIMIT ${all ? EXPORT_LIMIT : take} OFFSET ${all ? 0 : skip}`,
    db.$queryRaw<Record<string, unknown>[]>`
      SELECT COUNT(*)::int AS "rowCount" ${sums.length ? Prisma.join(sums, "") : Prisma.empty} FROM (${source}) t`,
  ]);
  const { rowCount, ...totalValues } = totals[0]!;
  return {
    slug,
    title: definition.title,
    columns: definition.columns,
    rows: rows.map(normalise),
    totals: summed.length ? (totalValues as ReportRow) : null,
    total: rowCount as number,
    page,
    pageSize,
  };
}
export type ReportResult = Awaited<ReturnType<typeof runReport>>;
