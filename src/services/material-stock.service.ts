import type { AdjustmentReason, MaterialMovementType, Prisma } from "@/generated/prisma/client";
import type { Decimal } from "decimal.js";
import { isExpired, takeFromBatches } from "@/domain/batches";
import { ZERO, dec, type DecimalLike } from "@/domain/decimal";
import { conflict, invalid } from "@/domain/errors";
import { dateString, formatDate, parseDate, today } from "@/lib/dates";
import { formatQuantity } from "@/lib/format";
import type { Db, Tx } from "@/lib/db";

/**
 * The only code that changes raw-material balances. Each call moves one quantity between
 * two places, inside the caller's transaction, and writes one ledger row per batch.
 *
 * Two balances are kept: per material and per batch. The one per material changes first;
 * its row lock keeps two requests from picking the same batch at the same time.
 */

type Place = "STORE" | "PRODUCTION" | null;

const ROUTES: Record<Exclude<MaterialMovementType, "REVERSAL">, { from: Place; to: Place }> = {
  PURCHASE: { from: null, to: "STORE" },
  ISSUE_TO_PRODUCTION: { from: "STORE", to: "PRODUCTION" },
  RETURN_FROM_PRODUCTION: { from: "PRODUCTION", to: "STORE" },
  CONSUMPTION: { from: "PRODUCTION", to: null },
  WASTAGE: { from: "PRODUCTION", to: null },
  ADJUSTMENT_IN: { from: null, to: "STORE" },
  ADJUSTMENT_OUT: { from: "STORE", to: null },
};

interface MovementLinks {
  productionOrderId?: string | null;
  purchaseId?: string | null;
  materialIssueId?: string | null;
  productionReportId?: string | null;
  adjustmentReason?: AdjustmentReason | null;
  referenceNumber?: string | null;
  notes?: string | null;
}

export interface MaterialMovementInput extends MovementLinks {
  type: Exclude<MaterialMovementType, "REVERSAL">;
  rawMaterialId: string;
  quantityBase: DecimalLike;
  /**
   * The batch to use. Needed when stock comes in from outside. Otherwise it may be left out:
   * the batch that expires first is used first, and what comes back is the batch that expires last.
   */
  batchId?: string | null;
  /** Derived from the source document line, so the same line can never post twice. */
  key: string;
}

export async function applyMaterialMovement(tx: Tx, userId: string, input: MaterialMovementInput): Promise<void> {
  const { from, to } = ROUTES[input.type];
  const quantity = dec(input.quantityBase);
  if (!quantity.greaterThan(0)) throw invalid("INVALID_QUANTITY", "A stock movement must be more than 0.");
  await moveTotal(tx, { ...input, from, to, quantity });
  for (const pick of await chooseBatches(tx, input, from, quantity)) {
    await moveBatch(tx, userId, { ...input, ...pick, movementType: input.type, from, to, reversalOfId: null, key: `${input.key}:${pick.batchId}` });
  }
}

/** True when a movement with this key was already written, for one batch or for several. */
export async function isPosted(tx: Tx, key: string): Promise<boolean> {
  return (await tx.materialStockMovement.findFirst({ where: { OR: [{ idempotencyKey: key }, { idempotencyKey: { startsWith: `${key}:` } }] }, select: { id: true } })) !== null;
}

/** Materials are processed in a fixed order so that concurrent postings cannot deadlock. */
export const inLockOrder = <T extends { rawMaterialId: string }>(items: T[]): T[] =>
  [...items].sort((a, b) => (a.rawMaterialId < b.rawMaterialId ? -1 : a.rawMaterialId > b.rawMaterialId ? 1 : 0));

/** Writes the mirror image of every movement that has not been reversed yet. */
export async function reverseMaterialMovements(
  tx: Tx,
  userId: string,
  where: Pick<Prisma.MaterialStockMovementWhereInput, "purchaseId" | "materialIssueId" | "productionReportId">,
  notes: string,
): Promise<void> {
  const originals = await tx.materialStockMovement.findMany({
    where: { ...where, movementType: { not: "REVERSAL" }, reversedBy: { is: null } },
    orderBy: [{ rawMaterialId: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  });
  for (const original of originals) {
    const reversed = {
      from: original.toBucket,
      to: original.fromBucket,
      rawMaterialId: original.rawMaterialId,
      quantity: dec(original.quantityBase),
      productionOrderId: original.productionOrderId,
      purchaseId: original.purchaseId,
      materialIssueId: original.materialIssueId,
      productionReportId: original.productionReportId,
      referenceNumber: original.referenceNumber,
      notes,
    };
    await moveTotal(tx, reversed);
    await moveBatch(tx, userId, { ...reversed, batchId: original.batchId, movementType: "REVERSAL", reversalOfId: original.id, key: `reversal:${original.id}` });
  }
}

interface Move extends MovementLinks {
  from: Place;
  to: Place;
  rawMaterialId: string;
  quantity: Decimal;
}

async function moveTotal(tx: Tx, input: Move): Promise<void> {
  if ((input.from === "PRODUCTION" || input.to === "PRODUCTION") && !input.productionOrderId) {
    throw new Error("Movements in or out of production need a production order.");
  }
  if (input.from) await decrease(tx, input.rawMaterialId, input.from, input.productionOrderId ?? null, input.quantity);
  if (input.to) await increase(tx, input.rawMaterialId, input.to, input.productionOrderId ?? null, input.quantity);
}

/** The batches that together give `quantity`. The caller has already changed, and so locked, the balance of the material. */
async function chooseBatches(tx: Tx, input: MaterialMovementInput, from: Place, quantity: Decimal) {
  if (!from) {
    if (!input.batchId) throw new Error("Stock that comes in needs a batch.");
    return [{ batchId: input.batchId, quantity }];
  }
  const rows = await tx.materialBatchBalance.findMany({
    where: { rawMaterialId: input.rawMaterialId, bucketType: from, productionOrderId: from === "PRODUCTION" ? input.productionOrderId : null, quantityBase: { gt: 0 } },
    orderBy: [{ batch: { expiryDate: { sort: "asc", nulls: "last" } } }, { batch: { receivedDate: "asc" } }, { batch: { batchNumber: "asc" } }],
    include: { batch: { select: { batchNumber: true, expiryDate: true } } },
  });
  if (input.type === "RETURN_FROM_PRODUCTION") rows.reverse();
  // Expired material must not go into a product. It can still be counted, wasted or thrown away.
  const now = today();
  const usable = input.type === "ISSUE_TO_PRODUCTION" ? rows.filter((row) => !isExpired(row.batch.expiryDate && dateString(row.batch.expiryDate), now)) : rows;
  const allowed = input.batchId ? usable.filter((row) => row.batchId === input.batchId) : usable;
  const { picks, missing } = takeFromBatches(allowed.map((row) => ({ batchId: row.batchId, quantity: row.quantityBase })), quantity);
  if (missing.isZero()) return picks;

  const material = await tx.rawMaterial.findUnique({ where: { id: input.rawMaterialId }, include: { baseUnit: true } });
  const unit = material?.baseUnit.code ?? "";
  const available = quantity.minus(missing);
  const details = { rawMaterialId: input.rawMaterialId, needed: quantity.toString(), available: available.toString() };
  if (input.batchId) {
    const batch = await tx.materialBatch.findFirst({ where: { id: input.batchId, rawMaterialId: input.rawMaterialId } });
    if (!batch) throw invalid("UNKNOWN_BATCH", `The chosen batch does not belong to ${material?.materialName ?? "this material"}.`);
    if (usable.length < rows.length && isExpired(batch.expiryDate && dateString(batch.expiryDate), now)) {
      throw conflict("BATCH_EXPIRED", `${material?.materialName}: batch ${batch.batchNumber} expired on ${formatDate(batch.expiryDate)} and cannot be used.`, details);
    }
    throw conflict("INSUFFICIENT_STOCK", `Not enough ${material?.materialName} in batch ${batch.batchNumber}: ${formatQuantity(quantity, unit)} needed, ${formatQuantity(available, unit)} there.`, details);
  }
  throw conflict(
    "INSUFFICIENT_STOCK",
    `Not enough ${material?.materialName ?? "material"} that can still be used: ${formatQuantity(quantity, unit)} needed, ${formatQuantity(available, unit)} in the store. The rest has expired.`,
    details,
  );
}

async function moveBatch(
  tx: Tx,
  userId: string,
  input: Move & { batchId: string; movementType: MaterialMovementType; reversalOfId: string | null; key: string },
): Promise<void> {
  const { quantity } = input;
  const orderId = input.productionOrderId ?? null;
  if (input.from) await decreaseBatch(tx, input.batchId, input.from, orderId, quantity);
  if (input.to) await increaseBatch(tx, input.batchId, input.rawMaterialId, input.to, orderId, quantity);

  await tx.materialStockMovement.create({
    data: {
      rawMaterialId: input.rawMaterialId,
      batchId: input.batchId,
      movementType: input.movementType,
      fromBucket: input.from,
      toBucket: input.to,
      productionOrderId: input.productionOrderId ?? null,
      purchaseId: input.purchaseId ?? null,
      materialIssueId: input.materialIssueId ?? null,
      productionReportId: input.productionReportId ?? null,
      adjustmentReason: input.adjustmentReason ?? null,
      reversalOfId: input.reversalOfId,
      quantityBase: quantity.toFixed(4),
      referenceNumber: input.referenceNumber ?? null,
      notes: input.notes ?? null,
      createdById: userId,
      idempotencyKey: input.key,
    },
  });
}

async function increase(tx: Tx, materialId: string, bucket: "STORE" | "PRODUCTION", orderId: string | null, quantity: Decimal) {
  const amount = quantity.toFixed(4);
  if (bucket === "STORE") {
    await tx.$executeRaw`
      INSERT INTO material_stock_balances (id, raw_material_id, bucket_type, quantity_base, updated_at)
      VALUES (gen_random_uuid(), ${materialId}::uuid, 'STORE', ${amount}::numeric, now())
      ON CONFLICT (raw_material_id) WHERE bucket_type = 'STORE'
      DO UPDATE SET quantity_base = material_stock_balances.quantity_base + EXCLUDED.quantity_base, updated_at = now()`;
  } else {
    await tx.$executeRaw`
      INSERT INTO material_stock_balances (id, raw_material_id, bucket_type, production_order_id, quantity_base, updated_at)
      VALUES (gen_random_uuid(), ${materialId}::uuid, 'PRODUCTION', ${orderId}::uuid, ${amount}::numeric, now())
      ON CONFLICT (raw_material_id, production_order_id) WHERE bucket_type = 'PRODUCTION'
      DO UPDATE SET quantity_base = material_stock_balances.quantity_base + EXCLUDED.quantity_base, updated_at = now()`;
  }
}

/** Checks and decreases in one statement: there is no gap for another request to use the same stock. */
async function decrease(tx: Tx, materialId: string, bucket: "STORE" | "PRODUCTION", orderId: string | null, quantity: Decimal) {
  const amount = quantity.toFixed(4);
  const changed =
    bucket === "STORE"
      ? await tx.$executeRaw`
          UPDATE material_stock_balances SET quantity_base = quantity_base - ${amount}::numeric, updated_at = now()
          WHERE raw_material_id = ${materialId}::uuid AND bucket_type = 'STORE' AND quantity_base >= ${amount}::numeric`
      : await tx.$executeRaw`
          UPDATE material_stock_balances SET quantity_base = quantity_base - ${amount}::numeric, updated_at = now()
          WHERE raw_material_id = ${materialId}::uuid AND bucket_type = 'PRODUCTION'
            AND production_order_id = ${orderId}::uuid AND quantity_base >= ${amount}::numeric`;
  if (changed === 1) return;

  const [material, balance] = await Promise.all([
    tx.rawMaterial.findUnique({ where: { id: materialId }, include: { baseUnit: true } }),
    tx.materialStockBalance.findFirst({ where: { rawMaterialId: materialId, bucketType: bucket, productionOrderId: orderId } }),
  ]);
  const unit = material?.baseUnit.code ?? "";
  const available = dec(balance?.quantityBase ?? 0);
  const where = bucket === "STORE" ? "in the store" : "held for this order";
  throw conflict(
    "INSUFFICIENT_STOCK",
    `Not enough ${material?.materialName ?? "material"}: ${formatQuantity(quantity, unit)} needed, ${formatQuantity(available, unit)} ${where}.`,
    { rawMaterialId: materialId, needed: quantity.toString(), available: available.toString() },
  );
}

async function increaseBatch(tx: Tx, batchId: string, materialId: string, bucket: "STORE" | "PRODUCTION", orderId: string | null, quantity: Decimal) {
  const amount = quantity.toFixed(4);
  if (bucket === "STORE") {
    await tx.$executeRaw`
      INSERT INTO material_batch_balances (id, batch_id, raw_material_id, bucket_type, quantity_base, updated_at)
      VALUES (gen_random_uuid(), ${batchId}::uuid, ${materialId}::uuid, 'STORE', ${amount}::numeric, now())
      ON CONFLICT (batch_id) WHERE bucket_type = 'STORE'
      DO UPDATE SET quantity_base = material_batch_balances.quantity_base + EXCLUDED.quantity_base, updated_at = now()`;
  } else {
    await tx.$executeRaw`
      INSERT INTO material_batch_balances (id, batch_id, raw_material_id, bucket_type, production_order_id, quantity_base, updated_at)
      VALUES (gen_random_uuid(), ${batchId}::uuid, ${materialId}::uuid, 'PRODUCTION', ${orderId}::uuid, ${amount}::numeric, now())
      ON CONFLICT (batch_id, production_order_id) WHERE bucket_type = 'PRODUCTION'
      DO UPDATE SET quantity_base = material_batch_balances.quantity_base + EXCLUDED.quantity_base, updated_at = now()`;
  }
}

async function decreaseBatch(tx: Tx, batchId: string, bucket: "STORE" | "PRODUCTION", orderId: string | null, quantity: Decimal) {
  const amount = quantity.toFixed(4);
  const changed = await tx.$executeRaw`
    UPDATE material_batch_balances SET quantity_base = quantity_base - ${amount}::numeric, updated_at = now()
    WHERE batch_id = ${batchId}::uuid AND bucket_type = ${bucket}::"StockBucket"
      AND production_order_id IS NOT DISTINCT FROM ${bucket === "STORE" ? null : orderId}::uuid AND quantity_base >= ${amount}::numeric`;
  if (changed === 1) return;

  const batch = await tx.materialBatch.findUniqueOrThrow({
    where: { id: batchId },
    include: { rawMaterial: { include: { baseUnit: true } }, balances: { where: { bucketType: bucket, productionOrderId: bucket === "STORE" ? null : orderId } } },
  });
  const unit = batch.rawMaterial.baseUnit.code;
  const available = dec(batch.balances[0]?.quantityBase ?? 0);
  throw conflict(
    "INSUFFICIENT_STOCK",
    `${formatQuantity(quantity, unit)} ${batch.rawMaterial.materialName} of batch ${batch.batchNumber} would have to go back, but only ${formatQuantity(available, unit)} is still ${bucket === "STORE" ? "in the store" : "held for this order"}.`,
    { rawMaterialId: batch.rawMaterialId, batchId, needed: quantity.toString(), available: available.toString() },
  );
}

// ─────────────── Reading ───────────────

/** What may still be used today: the store without expired batches. */
export async function usableBalances(client: Db, materialIds: string[]): Promise<Map<string, Decimal>> {
  const rows = await client.materialBatchBalance.findMany({
    where: {
      bucketType: "STORE", rawMaterialId: { in: materialIds }, quantityBase: { gt: 0 },
      batch: { OR: [{ expiryDate: null }, { expiryDate: { gte: parseDate(today()) } }] },
    },
    select: { rawMaterialId: true, quantityBase: true },
  });
  const totals = new Map<string, Decimal>();
  for (const row of rows) totals.set(row.rawMaterialId, (totals.get(row.rawMaterialId) ?? ZERO).plus(dec(row.quantityBase)));
  return totals;
}

export async function heldBalances(client: Db, orderId: string): Promise<Map<string, Decimal>> {
  const rows = await client.materialStockBalance.findMany({
    where: { bucketType: "PRODUCTION", productionOrderId: orderId },
    select: { rawMaterialId: true, quantityBase: true },
  });
  return new Map(rows.map((row) => [row.rawMaterialId, dec(row.quantityBase)]));
}

/** Net issued per order and material, counting only posted issues. Key: `orderId:materialId`. */
export async function issuedQuantities(client: Db, orderIds: string[]): Promise<Map<string, Decimal>> {
  const rows = await client.materialIssueItem.findMany({
    where: { materialIssue: { productionOrderId: { in: orderIds }, status: "POSTED" } },
    select: { rawMaterialId: true, issuedQuantityBase: true, materialIssue: { select: { productionOrderId: true } } },
  });
  const totals = new Map<string, Decimal>();
  for (const row of rows) {
    const key = `${row.materialIssue.productionOrderId}:${row.rawMaterialId}`;
    totals.set(key, (totals.get(key) ?? ZERO).plus(dec(row.issuedQuantityBase)));
  }
  return totals;
}

export interface OrderMaterialUsage {
  issued: Decimal;
  consumed: Decimal;
  returned: Decimal;
  wasted: Decimal;
  held: Decimal;
}

const USAGE_FIELD: Partial<Record<MaterialMovementType, "issued" | "consumed" | "returned" | "wasted">> = {
  ISSUE_TO_PRODUCTION: "issued",
  CONSUMPTION: "consumed",
  RETURN_FROM_PRODUCTION: "returned",
  WASTAGE: "wasted",
};

/** Issued, consumed, returned, wasted (from the ledger, net of reversals) and held (from the balance). */
export async function orderUsage(client: Db, orderId: string): Promise<Map<string, OrderMaterialUsage>> {
  const [movements, held] = await Promise.all([
    client.materialStockMovement.groupBy({
      by: ["rawMaterialId", "movementType"],
      where: { productionOrderId: orderId, movementType: { not: "REVERSAL" }, reversedBy: { is: null } },
      _sum: { quantityBase: true },
    }),
    heldBalances(client, orderId),
  ]);
  const usage = new Map<string, OrderMaterialUsage>();
  const entry = (materialId: string) => {
    let row = usage.get(materialId);
    if (!row) {
      row = { issued: ZERO, consumed: ZERO, returned: ZERO, wasted: ZERO, held: held.get(materialId) ?? ZERO };
      usage.set(materialId, row);
    }
    return row;
  };
  for (const row of movements) {
    const name = USAGE_FIELD[row.movementType];
    if (name) entry(row.rawMaterialId)[name] = dec(row._sum.quantityBase ?? 0);
  }
  for (const materialId of held.keys()) entry(materialId);
  return usage;
}

export interface OrderBatchUsage extends OrderMaterialUsage {
  batchId: string;
  batchNumber: string;
  supplierBatchNumber: string | null;
  expiryDate: Date | null;
  rawMaterialId: string;
}

/** The same figures per batch: this is what connects raw material with a finished product batch. */
export async function orderBatchUsage(client: Db, orderId: string): Promise<OrderBatchUsage[]> {
  const batches = await client.materialBatch.findMany({
    where: { movements: { some: { productionOrderId: orderId, movementType: "ISSUE_TO_PRODUCTION", reversedBy: { is: null } } } },
    orderBy: [{ expiryDate: { sort: "asc", nulls: "last" } }, { receivedDate: "asc" }, { batchNumber: "asc" }],
    include: {
      balances: { where: { productionOrderId: orderId } },
      movements: { where: { productionOrderId: orderId, movementType: { not: "REVERSAL" }, reversedBy: { is: null } }, select: { movementType: true, quantityBase: true } },
    },
  });
  return batches.map((batch) => {
    const row: OrderBatchUsage = {
      batchId: batch.id, batchNumber: batch.batchNumber, supplierBatchNumber: batch.supplierBatchNumber, expiryDate: batch.expiryDate, rawMaterialId: batch.rawMaterialId,
      issued: ZERO, consumed: ZERO, returned: ZERO, wasted: ZERO, held: dec(batch.balances[0]?.quantityBase ?? 0),
    };
    for (const movement of batch.movements) {
      const name = USAGE_FIELD[movement.movementType];
      if (name) row[name] = row[name].plus(dec(movement.quantityBase));
    }
    return row;
  });
}
