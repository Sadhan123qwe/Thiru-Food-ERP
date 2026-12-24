import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { dec, roundMoney, sum } from "@/domain/decimal";
import { conflict, invalid, notFound } from "@/domain/errors";
import { assertSameDimension, toBase } from "@/domain/units";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { parseDate } from "@/lib/dates";
import { db, inTransaction, type Tx } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import {
  dateFilter, dateOnly, enumFilter, id, idFilter, idempotencyKey, optionalDate, optionalMoney, optionalText, pageQuery, positiveQuantity, searchText,
} from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { createBatch } from "@/modules/material-batches/create";
import { nextDocumentNumber } from "@/modules/numbering/service";
import { unitMap } from "@/modules/units/service";
import { createOnce } from "@/services/idempotency";
import { lock } from "@/services/locks";
import { applyMaterialMovement, inLockOrder, reverseMaterialMovements } from "@/services/material-stock.service";

const itemInput = z.object({
  rawMaterialId: id,
  quantity: positiveQuantity,
  unitId: id,
  /** Price per purchase unit; blank when not known yet. */
  unitPrice: optionalMoney,
  /** The last day the material may be used; blank when the packing shows none. */
  expiryDate: optionalDate,
  /** The batch or lot number printed by the supplier. */
  supplierBatchNumber: optionalText(60),
});
export const purchaseInput = z.object({
  supplierId: id,
  purchaseDate: dateOnly,
  invoiceNumber: optionalText(60),
  notes: optionalText(),
  items: z.array(itemInput).min(1, "Add at least one material.").max(100),
});
export const createPurchaseInput = purchaseInput.extend({ post: z.boolean().default(false), idempotencyKey });
export const PURCHASE_STATUSES = ["DRAFT", "POSTED", "CANCELLED"] as const;
export const purchaseQuery = z.object({
  ...pageQuery, q: searchText, supplierId: idFilter, status: enumFilter(PURCHASE_STATUSES), from: dateFilter, to: dateFilter,
});

const full = {
  supplier: true,
  createdBy: { select: { name: true } },
  items: { include: { rawMaterial: { include: { baseUnit: true } }, unit: true, batch: { select: { id: true, batchNumber: true, expiryDate: true, supplierBatchNumber: true } } }, orderBy: { createdAt: "asc" } },
} satisfies Prisma.PurchaseInclude;

export async function listPurchases(actor: Actor, query: Partial<z.output<typeof purchaseQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.PurchaseWhereInput = {
    supplierId: query.supplierId,
    status: query.status,
    purchaseDate: { gte: query.from ? parseDate(query.from) : undefined, lte: query.to ? parseDate(query.to) : undefined },
    OR: query.q
      ? [
          { purchaseNumber: { contains: query.q, mode: "insensitive" } },
          { invoiceNumber: { contains: query.q, mode: "insensitive" } },
          { supplier: { supplierName: { contains: query.q, mode: "insensitive" } } },
        ]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    db.purchase.findMany({
      where,
      orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }],
      skip,
      take,
      include: { supplier: { select: { supplierName: true } }, _count: { select: { items: true } } },
    }),
    db.purchase.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function getPurchase(actor: Actor, purchaseId: string) {
  requireOwner(actor);
  const purchase = await db.purchase.findUnique({ where: { id: purchaseId }, include: full });
  if (!purchase) throw notFound("This purchase");
  return purchase;
}

async function buildItems(tx: Tx, supplierId: string, purchaseDate: string, items: z.output<typeof itemInput>[]) {
  const supplier = await tx.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) throw invalid("UNKNOWN_SUPPLIER", "The selected supplier does not exist.");
  const [materials, units] = await Promise.all([
    tx.rawMaterial.findMany({ where: { id: { in: items.map((i) => i.rawMaterialId) } }, include: { baseUnit: true } }),
    unitMap(tx, items.map((i) => i.unitId)),
  ]);
  const byId = new Map(materials.map((m) => [m.id, m]));
  const rows = items.map((item) => {
    const material = byId.get(item.rawMaterialId);
    if (!material) throw invalid("UNKNOWN_MATERIAL", "A selected material does not exist.");
    const unit = units.get(item.unitId)!;
    assertSameDimension(unit, material.baseUnit);
    const quantityBase = toBase(item.quantity, unit);
    if (quantityBase.isZero()) throw invalid("INVALID_QUANTITY", `${material.materialName}: the quantity is too small.`);
    if (item.expiryDate && item.expiryDate < purchaseDate) throw invalid("INVALID_EXPIRY", `${material.materialName}: the expiry date is before the purchase date.`);
    return {
      rawMaterialId: item.rawMaterialId,
      quantity: item.quantity,
      unitId: item.unitId,
      conversionFactorSnapshot: unit.conversionFactorToBase,
      quantityBase: quantityBase.toFixed(4),
      unitPrice: item.unitPrice,
      totalPrice: roundMoney(dec(item.quantity).times(dec(item.unitPrice ?? 0))).toFixed(2),
      expiryDate: item.expiryDate ? parseDate(item.expiryDate) : null,
      supplierBatchNumber: item.supplierBatchNumber,
    };
  });
  return { rows, totalAmount: sum(rows.map((r) => r.totalPrice)).toFixed(2) };
}

export async function createPurchase(actor: Actor, input: z.output<typeof createPurchaseInput>) {
  requireOwner(actor);
  const { id: purchaseId } = await createOnce(
    input.idempotencyKey,
    actor.userId,
    async (key) => {
      const found = await db.purchase.findUnique({ where: { idempotencyKey: key } });
      return found && { id: found.id, ownerId: found.createdById };
    },
    () =>
      inTransaction(async (tx) => {
        const { rows, totalAmount } = await buildItems(tx, input.supplierId, input.purchaseDate, input.items);
        const purchase = await tx.purchase.create({
          data: {
            purchaseNumber: await nextDocumentNumber(tx, "PUR"),
            supplierId: input.supplierId,
            purchaseDate: parseDate(input.purchaseDate),
            invoiceNumber: input.invoiceNumber,
            notes: input.notes,
            totalAmount,
            createdById: actor.userId,
            idempotencyKey: input.idempotencyKey ?? null,
            items: { create: rows },
          },
        });
        await writeAudit(tx, actor, "PURCHASE_CREATED", "Purchase", purchase.id, {
          new: { purchaseNumber: purchase.purchaseNumber, totalAmount, items: rows.length },
        });
        if (input.post) await postInside(tx, actor, purchase.id);
        return { id: purchase.id, ownerId: actor.userId };
      }),
  );
  return getPurchase(actor, purchaseId);
}

export async function updatePurchase(actor: Actor, purchaseId: string, input: z.output<typeof purchaseInput>) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "purchase", purchaseId);
    const purchase = await tx.purchase.findUniqueOrThrow({ where: { id: purchaseId } });
    if (purchase.status !== "DRAFT") {
      throw conflict("NOT_EDITABLE", "Only a draft purchase can be changed. Cancel this one and record it again.");
    }
    const { rows, totalAmount } = await buildItems(tx, input.supplierId, input.purchaseDate, input.items);
    await tx.purchaseItem.deleteMany({ where: { purchaseId } });
    await tx.purchase.update({
      where: { id: purchaseId },
      data: {
        supplierId: input.supplierId,
        purchaseDate: parseDate(input.purchaseDate),
        invoiceNumber: input.invoiceNumber,
        notes: input.notes,
        totalAmount,
        items: { create: rows },
      },
    });
    await writeAudit(tx, actor, "PURCHASE_UPDATED", "Purchase", purchaseId, { old: { totalAmount: purchase.totalAmount }, new: { totalAmount } });
  });
  return getPurchase(actor, purchaseId);
}

async function postInside(tx: Tx, actor: Actor, purchaseId: string): Promise<void> {
  await lock(tx, "purchase", purchaseId);
  const purchase = await tx.purchase.findUniqueOrThrow({ where: { id: purchaseId }, include: { items: true } });
  if (purchase.status === "POSTED") return; // A repeated request changes nothing.
  if (purchase.status === "CANCELLED") throw conflict("PURCHASE_CANCELLED", "A cancelled purchase cannot be posted.");
  for (const item of inLockOrder(purchase.items)) {
    const batch = await createBatch(tx, actor, {
      rawMaterialId: item.rawMaterialId,
      purchaseItemId: item.id,
      supplierBatchNumber: item.supplierBatchNumber,
      receivedDate: purchase.purchaseDate,
      expiryDate: item.expiryDate,
      receivedQuantityBase: item.quantityBase,
      totalPrice: item.unitPrice === null ? null : item.totalPrice,
    });
    await applyMaterialMovement(tx, actor.userId, {
      type: "PURCHASE",
      rawMaterialId: item.rawMaterialId,
      batchId: batch.id,
      quantityBase: item.quantityBase,
      purchaseId,
      referenceNumber: purchase.purchaseNumber,
      key: `purchase:${purchaseId}:${item.id}`,
    });
  }
  await tx.purchase.update({ where: { id: purchaseId }, data: { status: "POSTED", postedAt: new Date() } });
  await writeAudit(tx, actor, "PURCHASE_POSTED", "Purchase", purchaseId, { new: { purchaseNumber: purchase.purchaseNumber } });
}

export async function postPurchase(actor: Actor, purchaseId: string) {
  requireOwner(actor);
  await inTransaction((tx) => postInside(tx, actor, purchaseId));
  return getPurchase(actor, purchaseId);
}

/** A draft is simply closed. A posted purchase is reversed, provided its batches are still complete in the store. */
export async function cancelPurchase(actor: Actor, purchaseId: string, reason: string) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "purchase", purchaseId);
    const purchase = await tx.purchase.findUniqueOrThrow({ where: { id: purchaseId } });
    if (purchase.status === "CANCELLED") return;
    if (purchase.status === "POSTED") {
      await reverseMaterialMovements(tx, actor.userId, { purchaseId }, `Purchase cancelled: ${reason}`);
    }
    await tx.purchase.update({ where: { id: purchaseId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason } });
    await writeAudit(tx, actor, "PURCHASE_CANCELLED", "Purchase", purchaseId, { old: { status: purchase.status }, new: { reason } });
  });
  return getPurchase(actor, purchaseId);
}
