import { z } from "zod";
import { ZERO, dec } from "@/domain/decimal";
import { conflict, invalid, notFound } from "@/domain/errors";
import { assertTransition, canIssueMaterial } from "@/domain/order-state";
import { shortage } from "@/domain/requirements";
import { assertSameDimension, toBase } from "@/domain/units";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { dateString, parseDate, today } from "@/lib/dates";
import { db, inTransaction, type Tx } from "@/lib/db";
import { id, idempotencyKey, optionalId, optionalText, positiveQuantity } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { nextDocumentNumber } from "@/modules/numbering/service";
import { unitMap } from "@/modules/units/service";
import { createOnce } from "@/services/idempotency";
import { lock } from "@/services/locks";
import { applyMaterialMovement, inLockOrder, issuedQuantities, reverseMaterialMovements } from "@/services/material-stock.service";

export const issueInput = z.object({
  items: z
    .array(z.object({
      rawMaterialId: id, quantity: positiveQuantity, unitId: id, notes: optionalText(300),
      /** Empty: the batch that expires first, then the next one. */
      batchId: optionalId,
    }))
    .min(1, "Enter a quantity for at least one ingredient.")
    .max(60),
  notes: optionalText(500),
  post: z.boolean().default(true),
  idempotencyKey,
});

const full = {
  issuedBy: { select: { name: true } },
  items: { include: { rawMaterial: { include: { baseUnit: true } }, batch: { select: { id: true, batchNumber: true } } } },
} as const;

export async function listIssues(actor: Actor, orderId: string) {
  requireOwner(actor);
  return db.materialIssue.findMany({ where: { productionOrderId: orderId }, orderBy: { createdAt: "desc" }, include: full });
}

async function getIssue(issueId: string) {
  const issue = await db.materialIssue.findUnique({ where: { id: issueId }, include: full });
  if (!issue) throw notFound("This material issue");
  return issue;
}

export async function createIssue(actor: Actor, orderId: string, input: z.output<typeof issueInput>) {
  requireOwner(actor);
  const { id: issueId } = await createOnce(
    input.idempotencyKey,
    actor.userId,
    async (key) => {
      const found = await db.materialIssue.findUnique({ where: { idempotencyKey: key } });
      return found && { id: found.id, ownerId: found.issuedById };
    },
    () =>
      inTransaction(async (tx) => {
        await lock(tx, "order", orderId);
        const order = await tx.productionOrder.findUniqueOrThrow({
          where: { id: orderId },
          include: { ingredients: { include: { rawMaterial: { include: { baseUnit: true } } } } },
        });
        if (!canIssueMaterial(order.status)) throw conflict("ORDER_NOT_OPEN", "Material can only be issued to an active, open order.");
        const [units, issued] = await Promise.all([unitMap(tx, input.items.map((i) => i.unitId)), issuedQuantities(tx, [orderId])]);
        const chosen = input.items.filter((i) => i.batchId);
        const batches = await tx.materialBatch.count({ where: { OR: chosen.map((i) => ({ id: i.batchId!, rawMaterialId: i.rawMaterialId })) } });
        if (batches !== chosen.length) throw invalid("UNKNOWN_BATCH", "A chosen batch does not belong to its ingredient.");
        const seen = new Set<string>();
        const items = input.items.map((item) => {
          const ingredient = order.ingredients.find((i) => i.rawMaterialId === item.rawMaterialId);
          if (!ingredient) throw invalid("NOT_AN_INGREDIENT", "A selected material is not part of this order's recipe.");
          if (seen.has(item.rawMaterialId)) throw invalid("DUPLICATE_INGREDIENT", `${ingredient.materialNameSnapshot} is listed twice.`);
          seen.add(item.rawMaterialId);
          const unit = units.get(item.unitId)!;
          assertSameDimension(unit, ingredient.rawMaterial.baseUnit);
          const quantity = toBase(item.quantity, unit);
          const outstanding = shortage(ingredient.totalRequiredBase, issued.get(`${orderId}:${item.rawMaterialId}`) ?? ZERO);
          if (quantity.greaterThan(outstanding) && !item.notes && !input.notes) {
            throw invalid("OVER_ISSUE_NOTE", `${ingredient.materialNameSnapshot}: this is more than the recipe still needs. Add a note explaining why.`);
          }
          return {
            rawMaterialId: item.rawMaterialId,
            requestedQuantityBase: outstanding.toFixed(4),
            issuedQuantityBase: quantity.toFixed(4),
            batchId: item.batchId,
            unitId: item.unitId,
            notes: item.notes,
          };
        });
        const issue = await tx.materialIssue.create({
          data: {
            issueNumber: await nextDocumentNumber(tx, "ISS"),
            productionOrderId: orderId,
            issuedById: actor.userId,
            issueDate: parseDate(today()),
            notes: input.notes,
            idempotencyKey: input.idempotencyKey ?? null,
            items: { create: items },
          },
        });
        if (input.post) await postInside(tx, actor, issue.id);
        return { id: issue.id, ownerId: actor.userId };
      }),
  );
  return getIssue(issueId);
}

/** The caller must hold the order lock. */
async function postInside(tx: Tx, actor: Actor, issueId: string): Promise<void> {
  await lock(tx, "issue", issueId);
  const issue = await tx.materialIssue.findUniqueOrThrow({ where: { id: issueId }, include: { items: true, productionOrder: true } });
  if (issue.status === "POSTED") return;
  if (issue.status === "CANCELLED") throw conflict("ISSUE_CANCELLED", "A cancelled issue cannot be posted.");
  if (!canIssueMaterial(issue.productionOrder.status)) throw conflict("ORDER_NOT_OPEN", "Material can only be issued to an active, open order.");
  for (const item of inLockOrder(issue.items)) {
    await applyMaterialMovement(tx, actor.userId, {
      type: "ISSUE_TO_PRODUCTION",
      rawMaterialId: item.rawMaterialId,
      batchId: item.batchId,
      quantityBase: item.issuedQuantityBase,
      productionOrderId: issue.productionOrderId,
      materialIssueId: issueId,
      referenceNumber: issue.issueNumber,
      notes: item.notes,
      key: `issue:${issueId}:${item.id}`,
    });
  }
  await tx.materialIssue.update({ where: { id: issueId }, data: { status: "POSTED", postedAt: new Date() } });
  await refreshIssueStatus(tx, issue.productionOrderId);
  await writeAudit(tx, actor, "MATERIAL_ISSUED", "ProductionOrder", issue.productionOrderId, {
    new: { issueNumber: issue.issueNumber, items: issue.items.map((i) => ({ rawMaterialId: i.rawMaterialId, quantityBase: i.issuedQuantityBase })) },
  });
}

/** PLANNED ↔ MATERIALS_ISSUED, depending on whether every ingredient is covered. */
async function refreshIssueStatus(tx: Tx, orderId: string): Promise<void> {
  const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId }, include: { ingredients: true } });
  if (order.status !== "PLANNED" && order.status !== "MATERIALS_ISSUED") return;
  const issued = await issuedQuantities(tx, [orderId]);
  const complete = order.ingredients.every((i) => dec(issued.get(`${orderId}:${i.rawMaterialId}`) ?? ZERO).greaterThanOrEqualTo(dec(i.totalRequiredBase)));
  const next = complete || order.materialExceptionReason ? "MATERIALS_ISSUED" : "PLANNED";
  if (next === order.status) return;
  assertTransition(order.status, next);
  await tx.productionOrder.update({ where: { id: orderId }, data: { status: next, version: { increment: 1 } } });
}

export async function postIssue(actor: Actor, issueId: string) {
  requireOwner(actor);
  const { productionOrderId } = await getIssue(issueId);
  await inTransaction(async (tx) => {
    await lock(tx, "order", productionOrderId);
    await postInside(tx, actor, issueId);
  });
  return getIssue(issueId);
}

/** Possible only while the material is still held for the order. */
export async function cancelIssue(actor: Actor, issueId: string, reason: string) {
  requireOwner(actor);
  const { productionOrderId } = await getIssue(issueId);
  await inTransaction(async (tx) => {
    await lock(tx, "order", productionOrderId);
    await lock(tx, "issue", issueId);
    const issue = await tx.materialIssue.findUniqueOrThrow({ where: { id: issueId }, include: { productionOrder: true } });
    if (issue.status === "CANCELLED") return;
    if (issue.status === "POSTED") {
      if (!canIssueMaterial(issue.productionOrder.status)) {
        throw conflict("ORDER_CLOSED", "The order is closed. Settle the held material instead.");
      }
      await reverseMaterialMovements(tx, actor.userId, { materialIssueId: issueId }, `Issue cancelled: ${reason}`);
    }
    await tx.materialIssue.update({ where: { id: issueId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason } });
    if (issue.status === "POSTED") await refreshIssueStatus(tx, productionOrderId);
    await writeAudit(tx, actor, "MATERIAL_ISSUE_CANCELLED", "ProductionOrder", productionOrderId, {
      new: { issueNumber: issue.issueNumber, reason, issueDate: dateString(issue.issueDate) },
    });
  });
  return getIssue(issueId);
}
