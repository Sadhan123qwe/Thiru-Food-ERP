import { conflict } from "@/domain/errors";
import { assertTransition } from "@/domain/order-state";
import type { Actor } from "@/lib/auth/actor";
import type { Tx } from "@/lib/db";
import { writeAudit } from "@/modules/audit/service";
import { lock } from "@/services/locks";
import { applyMaterialMovement, heldBalances, inLockOrder } from "@/services/material-stock.service";

/** Moves everything still held for an order back to the store. `tag` keeps the keys unique. */
export async function returnHeldMaterial(
  tx: Tx,
  actor: Actor,
  order: { id: string; orderNumber: string; version: number },
  tag: "cancel" | "complete",
  notes: string,
): Promise<number> {
  const held = [...(await heldBalances(tx, order.id))]
    .filter(([, quantity]) => quantity.greaterThan(0))
    .map(([rawMaterialId, quantity]) => ({ rawMaterialId, quantity }));
  for (const { rawMaterialId, quantity } of inLockOrder(held)) {
    await applyMaterialMovement(tx, actor.userId, {
      type: "RETURN_FROM_PRODUCTION",
      rawMaterialId,
      quantityBase: quantity,
      productionOrderId: order.id,
      referenceNumber: order.orderNumber,
      notes,
      key: `order:${order.id}:${tag}:v${order.version}:${rawMaterialId}`,
    });
  }
  return held.length;
}

/** Cancels one order. Issued material must be returned as part of the same step. */
export async function cancelOrderInside(tx: Tx, actor: Actor, orderId: string, reason: string, returnMaterials: boolean): Promise<void> {
  await lock(tx, "order", orderId);
  const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId } });
  if (order.status === "CANCELLED") return;
  if (order.status === "IN_PROGRESS" || order.status === "PARTIALLY_COMPLETED") {
    throw conflict("PRODUCTION_STARTED", "Production has already started. Complete the order with a shortfall reason instead.");
  }
  assertTransition(order.status, "CANCELLED");
  const outstanding = [...(await heldBalances(tx, orderId)).values()].some((quantity) => quantity.greaterThan(0));
  if (outstanding && !returnMaterials) {
    throw conflict(
      "MATERIAL_OUTSTANDING",
      `Material is still issued to ${order.orderNumber}. Confirm that it goes back to the store before cancelling.`,
    );
  }
  if (outstanding) await returnHeldMaterial(tx, actor, order, "cancel", `Order cancelled: ${reason}`);
  await tx.materialIssue.updateMany({
    where: { productionOrderId: orderId, status: "DRAFT" },
    data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: "Order cancelled" },
  });
  await tx.productionOrder.update({
    where: { id: orderId },
    data: { status: "CANCELLED", cancelReason: reason, version: { increment: 1 } },
  });
  await writeAudit(tx, actor, "ORDER_CANCELLED", "ProductionOrder", orderId, { old: { status: order.status }, new: { reason, returnMaterials } });
}
