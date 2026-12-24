import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { EXPIRY_NOTICE_DAYS, isExpired } from "@/domain/batches";
import { ZERO, dec, sum, type DecimalLike } from "@/domain/decimal";
import { conflict, notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { addDays, dateString, parseDate, today } from "@/lib/dates";
import { db, inTransaction } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import { enumFilter, idFilter, optionalDate, optionalMoney, optionalText, pageQuery, searchText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { lock } from "@/services/locks";

export const BATCH_VIEWS = ["IN_STOCK", "SOON", "EXPIRED", "USED_UP"] as const;
export const batchQuery = z.object({ ...pageQuery, q: searchText, materialId: idFilter, view: enumFilter(BATCH_VIEWS) });
export const updateBatchInput = z.object({
  expiryDate: optionalDate,
  supplierBatchNumber: optionalText(60),
  /** Ignored for batches from a purchase: their price is on the purchase. */
  totalPrice: optionalMoney,
  notes: optionalText(500),
});

export type BatchState = "OK" | "SOON" | "EXPIRED" | "NO_DATE";

export function batchState(expiryDate: Date | null, now = today()): BatchState {
  if (!expiryDate) return "NO_DATE";
  const date = dateString(expiryDate);
  if (isExpired(date, now)) return "EXPIRED";
  return date <= addDays(now, EXPIRY_NOTICE_DAYS) ? "SOON" : "OK";
}

const origin = {
  rawMaterial: { select: { id: true, materialName: true, materialCode: true, baseUnit: { select: { code: true } } } },
  purchaseItem: { select: { quantity: true, unitPrice: true, unit: { select: { code: true } }, purchase: { select: { id: true, purchaseNumber: true, status: true, supplier: { select: { supplierName: true } } } } } },
} satisfies Prisma.MaterialBatchInclude;

const inBucket = (balances: { bucketType: string; quantityBase: DecimalLike }[], bucket: "STORE" | "PRODUCTION") =>
  sum(balances.filter((b) => b.bucketType === bucket).map((b) => b.quantityBase));

const IN_STORE = { some: { bucketType: "STORE", quantityBase: { gt: 0 } } } as const;

export async function listBatches(actor: Actor, query: Partial<z.output<typeof batchQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const now = today();
  const byView: Record<(typeof BATCH_VIEWS)[number], Prisma.MaterialBatchWhereInput> = {
    IN_STOCK: { balances: { some: { quantityBase: { gt: 0 } } } },
    SOON: { balances: IN_STORE, expiryDate: { gte: parseDate(now), lte: parseDate(addDays(now, EXPIRY_NOTICE_DAYS)) } },
    EXPIRED: { balances: IN_STORE, expiryDate: { lt: parseDate(now) } },
    USED_UP: { balances: { none: { quantityBase: { gt: 0 } } } },
  };
  const where: Prisma.MaterialBatchWhereInput = {
    ...(query.view ? byView[query.view] : {}),
    rawMaterialId: query.materialId,
    OR: query.q
      ? [
          { batchNumber: { contains: query.q, mode: "insensitive" } },
          { supplierBatchNumber: { contains: query.q, mode: "insensitive" } },
          { rawMaterial: { materialName: { contains: query.q, mode: "insensitive" } } },
          { purchaseItem: { purchase: { purchaseNumber: { contains: query.q, mode: "insensitive" } } } },
        ]
      : undefined,
  };
  const newest = [{ receivedDate: "desc" }, { batchNumber: "desc" }] satisfies Prisma.MaterialBatchOrderByWithRelationInput[];
  const [rows, total] = await Promise.all([
    db.materialBatch.findMany({
      where,
      orderBy: !query.view || query.view === "USED_UP" ? newest : [{ expiryDate: { sort: "asc", nulls: "last" } }, { receivedDate: "asc" }, { batchNumber: "asc" }],
      skip,
      take,
      include: { ...origin, balances: { where: { quantityBase: { gt: 0 } }, select: { bucketType: true, quantityBase: true } } },
    }),
    db.materialBatch.count({ where }),
  ]);
  return {
    rows: rows.map(({ balances, ...batch }) => ({ ...batch, inStore: inBucket(balances, "STORE"), inProduction: inBucket(balances, "PRODUCTION"), state: batchState(batch.expiryDate, now) })),
    total, page, pageSize,
  };
}

/** One batch with every production order that used it: the way from raw material to finished product. */
export async function getBatch(actor: Actor, batchId: string) {
  requireOwner(actor);
  const batch = await db.materialBatch.findUnique({
    where: { id: batchId },
    include: {
      ...origin,
      createdBy: { select: { name: true } },
      balances: { where: { quantityBase: { gt: 0 } }, select: { bucketType: true, quantityBase: true, productionOrderId: true } },
      movements: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          reversedBy: { select: { id: true } },
          createdBy: { select: { name: true } },
          productionOrder: { select: { id: true, orderNumber: true, productNameSnapshot: true, status: true, completedGoodPackets: true, productionPlan: { select: { productionDate: true } } } },
          purchase: { select: { id: true, purchaseNumber: true } },
        },
      },
    },
  });
  if (!batch) throw notFound("This batch");
  const { balances, movements, ...rest } = batch;
  const orders = new Map<string, { order: NonNullable<(typeof movements)[number]["productionOrder"]>; issued: typeof ZERO; used: typeof ZERO; returned: typeof ZERO; wasted: typeof ZERO; held: typeof ZERO }>();
  const field = { ISSUE_TO_PRODUCTION: "issued", CONSUMPTION: "used", RETURN_FROM_PRODUCTION: "returned", WASTAGE: "wasted" } as const;
  for (const movement of movements) {
    if (!movement.productionOrder || movement.reversedBy || !(movement.movementType in field)) continue;
    const row = orders.get(movement.productionOrder.id) ?? {
      order: movement.productionOrder, issued: ZERO, used: ZERO, returned: ZERO, wasted: ZERO,
      held: dec(balances.find((b) => b.productionOrderId === movement.productionOrder!.id)?.quantityBase ?? 0),
    };
    const name = field[movement.movementType as keyof typeof field];
    row[name] = row[name].plus(dec(movement.quantityBase));
    orders.set(movement.productionOrder.id, row);
  }
  return {
    ...rest,
    inStore: inBucket(balances, "STORE"),
    inProduction: inBucket(balances, "PRODUCTION"),
    state: batchState(batch.expiryDate),
    usedIn: [...orders.values()],
    movements,
  };
}

/** Facts printed on the packing may be added or corrected later; quantities only change through movements. */
export async function updateBatch(actor: Actor, batchId: string, input: z.output<typeof updateBatchInput>) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "batch", batchId);
    const before = await tx.materialBatch.findUniqueOrThrow({ where: { id: batchId } });
    const totalPrice = before.purchaseItemId ? before.totalPrice?.toString() ?? null : input.totalPrice;
    if (input.expiryDate && before.purchaseItemId && input.expiryDate < dateString(before.receivedDate)) {
      throw conflict("INVALID_EXPIRY", "The expiry date is before the purchase date.");
    }
    await tx.materialBatch.update({
      where: { id: batchId },
      data: { expiryDate: input.expiryDate ? parseDate(input.expiryDate) : null, supplierBatchNumber: input.supplierBatchNumber, notes: input.notes, totalPrice },
    });
    await writeAudit(tx, actor, "BATCH_UPDATED", "MaterialBatch", batchId, {
      old: { expiryDate: before.expiryDate && dateString(before.expiryDate), supplierBatchNumber: before.supplierBatchNumber, totalPrice: before.totalPrice, notes: before.notes },
      new: { ...input, totalPrice, batchNumber: before.batchNumber },
    });
  });
  return getBatch(actor, batchId);
}

/** Batches with stock in the store, first the one that will be used first. For choosing in forms. */
export async function storeBatches(actor: Actor, materialIds: string[]) {
  requireOwner(actor);
  const now = today();
  const rows = await db.materialBatchBalance.findMany({
    where: { bucketType: "STORE", rawMaterialId: { in: materialIds }, quantityBase: { gt: 0 } },
    orderBy: [{ batch: { expiryDate: { sort: "asc", nulls: "last" } } }, { batch: { receivedDate: "asc" } }, { batch: { batchNumber: "asc" } }],
    select: { rawMaterialId: true, quantityBase: true, batch: { select: { id: true, batchNumber: true, expiryDate: true } } },
  });
  return rows.map(({ rawMaterialId, quantityBase, batch }) => ({
    id: batch.id, rawMaterialId, batchNumber: batch.batchNumber, expiryDate: batch.expiryDate && dateString(batch.expiryDate),
    expired: batchState(batch.expiryDate, now) === "EXPIRED", quantity: dec(quantityBase),
  }));
}
export type StoreBatch = Awaited<ReturnType<typeof storeBatches>>[number];

/** Batches in the store that have expired or will soon, the most urgent first. */
export async function expiringBatches(actor: Actor) {
  requireOwner(actor);
  const now = today();
  const rows = await db.materialBatch.findMany({
    where: { balances: IN_STORE, expiryDate: { lte: parseDate(addDays(now, EXPIRY_NOTICE_DAYS)) } },
    orderBy: [{ expiryDate: "asc" }, { batchNumber: "asc" }],
    include: { rawMaterial: { select: { materialName: true, baseUnit: { select: { code: true } } } }, balances: { where: { bucketType: "STORE" }, select: { bucketType: true, quantityBase: true } } },
  });
  return rows.map(({ balances, ...batch }) => ({
    id: batch.id, batchNumber: batch.batchNumber, materialName: batch.rawMaterial.materialName, unitCode: batch.rawMaterial.baseUnit.code,
    expiryDate: batch.expiryDate!, state: batchState(batch.expiryDate, now), inStore: inBucket(balances, "STORE"),
  }));
}
