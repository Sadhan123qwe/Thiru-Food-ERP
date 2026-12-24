import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { ZERO, dec } from "@/domain/decimal";
import { conflict, invalid, notFound } from "@/domain/errors";
import { ORDER_STATUSES, assertReopen, assertTransition, canComplete, progressStatus } from "@/domain/order-state";
import { assertUsageWithinHeld, heldInProduction, remainingPackets } from "@/domain/production";
import { requiredQuantity, shortage } from "@/domain/requirements";
import { requireEmployee, requireOwner, type Actor } from "@/lib/auth/actor";
import { parseDate, parseLocalDateTime } from "@/lib/dates";
import { db, inTransaction, type Tx } from "@/lib/db";
import { formatQuantity } from "@/lib/format";
import { pageArgs } from "@/lib/pagination";
import {
  dateFilter, enumFilter, id, idFilter, idempotencyKey, nonNegativeQuantity, optionalLocalDateTime, optionalText, pageQuery,
  positivePackets, reason, searchText,
} from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import {
  PRIORITIES, assertStockOrOverride, createOrderInside, planOrderInput, refreshPlanStatus,
} from "@/modules/production-plans/service";
import { assertActiveTeams, lockTeams, syncAssignments } from "@/modules/teams/assign";
import { lock } from "@/services/locks";
import { applyMaterialMovement, heldBalances, inLockOrder, orderBatchUsage, orderUsage, usableBalances } from "@/services/material-stock.service";
import { cancelOrderInside, returnHeldMaterial } from "./cancel";

export const createOrderInput = planOrderInput.extend({ productionPlanId: id, shortageOverrideReason: optionalText(500) });
export const updateOrderInput = z.object({
  targetPackets: positivePackets,
  priority: z.enum(PRIORITIES),
  instructions: optionalText(),
  plannedStartAt: optionalLocalDateTime,
  plannedEndAt: optionalLocalDateTime,
});
export const assignInput = z.object({ employeeIds: z.array(id).max(50), teamIds: z.array(id).max(20).default([]), notes: optionalText(300) });
const settlement = {
  rawMaterialId: id,
  consumed: nonNegativeQuantity.default("0"),
  returned: nonNegativeQuantity.default("0"),
  wasted: nonNegativeQuantity.default("0"),
};
/** An order can only be completed when all its material is accounted for. */
export const completeInput = z.object({
  shortfallReason: optionalText(500),
  /** What happened to the material that is still held. */
  leftovers: z.array(z.object({ ...settlement, wastageReason: optionalText(300) })).max(60).default([]),
  /** RETURN sends whatever is still held after that back to the store. */
  heldMaterial: z.enum(["RETURN"]).optional(),
});
export const cancelOrderInput = z.object({ reason, returnMaterials: z.boolean().default(false) });
export const reasonInput = z.object({ reason });
export const overproductionInput = z.object({ extraPackets: positivePackets, reason });
export const settleInput = z.object({
  items: z.array(z.object(settlement)).min(1).max(60),
  reason,
  idempotencyKey,
});
export const orderQuery = z.object({
  ...pageQuery,
  q: searchText,
  status: enumFilter(ORDER_STATUSES),
  employeeId: idFilter,
  productId: idFilter,
  from: dateFilter,
  to: dateFilter,
  /** "issue": orders that still need raw material. */
  view: enumFilter(["issue"]),
});

export async function listOrders(actor: Actor, query: Partial<z.output<typeof orderQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.ProductionOrderWhereInput = {
    status: query.status ?? (query.view === "issue" ? { in: ["PLANNED", "MATERIALS_ISSUED", "IN_PROGRESS", "PARTIALLY_COMPLETED"] } : undefined),
    productId: query.productId,
    assignments: query.employeeId ? { some: { employeeId: query.employeeId, isActive: true } } : undefined,
    productionPlan: {
      productionDate: { gte: query.from ? parseDate(query.from) : undefined, lte: query.to ? parseDate(query.to) : undefined },
    },
    OR: query.q
      ? [
          { orderNumber: { contains: query.q, mode: "insensitive" } },
          { productNameSnapshot: { contains: query.q, mode: "insensitive" } },
        ]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    db.productionOrder.findMany({
      where,
      orderBy: [{ productionPlan: { productionDate: "desc" } }, { priority: "desc" }, { orderNumber: "desc" }],
      skip,
      take,
      include: {
        productionPlan: { select: { id: true, planNumber: true, productionDate: true } },
        teams: { orderBy: { team: { teamName: "asc" } }, select: { team: { select: { id: true, teamName: true } } } },
        assignments: { where: { isActive: true }, include: { employee: { select: { id: true, fullName: true } } } },
        _count: { select: { reports: { where: { status: "SUBMITTED" } } } },
      },
    }),
    db.productionOrder.count({ where }),
  ]);
  return {
    rows: rows.map((order) => ({ ...order, remaining: remainingOf(order) })),
    total,
    page,
    pageSize,
  };
}

const remainingOf = (order: { targetPackets: number; completedGoodPackets: number; rejectedPackets: number }) =>
  remainingPackets({ target: order.targetPackets, good: order.completedGoodPackets, rejected: order.rejectedPackets });

/** Requirement, usable store stock and full usage per ingredient of one order. */
export async function orderMaterials(orderId: string) {
  const [ingredients, usage] = await Promise.all([
    db.productionOrderIngredient.findMany({ where: { productionOrderId: orderId }, orderBy: { sequence: "asc" } }),
    orderUsage(db, orderId),
  ]);
  const stock = await usableBalances(db, ingredients.map((i) => i.rawMaterialId));
  return ingredients.map((ingredient) => {
    const used = usage.get(ingredient.rawMaterialId) ?? { issued: ZERO, consumed: ZERO, returned: ZERO, wasted: ZERO, held: ZERO };
    const available = stock.get(ingredient.rawMaterialId) ?? ZERO;
    const remainingToIssue = shortage(ingredient.totalRequiredBase, used.issued);
    return {
      rawMaterialId: ingredient.rawMaterialId,
      materialName: ingredient.materialNameSnapshot,
      unitCode: ingredient.unitCodeSnapshot,
      preparationNotes: ingredient.preparationNotes,
      perPacket: dec(ingredient.recipeQuantityPerPacketBase),
      required: dec(ingredient.totalRequiredBase),
      available,
      remainingToIssue,
      shortage: shortage(remainingToIssue, available),
      ...used,
      reconciled: heldInProduction(used).equals(used.held),
    };
  });
}

export async function getOrder(actor: Actor, orderId: string) {
  requireOwner(actor);
  const order = await db.productionOrder.findUnique({
    where: { id: orderId },
    include: {
      productionPlan: true,
      product: { select: { id: true, productName: true } },
      recipeVersion: true,
      materialExceptionBy: { select: { name: true } },
      assignments: { orderBy: { assignedAt: "asc" }, include: { employee: { select: { id: true, fullName: true } }, assignedBy: { select: { name: true } } } },
      teams: { orderBy: { team: { teamName: "asc" } }, include: { team: { select: { id: true, teamName: true } } } },
      materialIssues: {
        orderBy: { createdAt: "desc" },
        include: {
          issuedBy: { select: { name: true } },
          items: { include: { rawMaterial: { include: { baseUnit: true } } } },
          movements: { where: { movementType: "ISSUE_TO_PRODUCTION" }, select: { rawMaterialId: true, quantityBase: true, batch: { select: { id: true, batchNumber: true } } } },
        },
      },
      reports: {
        where: { status: { not: "DRAFT" } },
        orderBy: { submittedAt: "desc" },
        include: {
          employee: { select: { fullName: true } },
          reviewedBy: { select: { name: true } },
          replacesReport: { select: { reportNumber: true } },
          replacedBy: { select: { reportNumber: true, status: true } },
          materials: { include: { rawMaterial: { include: { baseUnit: true } } } },
        },
      },
    },
  });
  if (!order) throw notFound("This production order");
  const [materials, batches, history] = await Promise.all([
    orderMaterials(orderId),
    orderBatchUsage(db, orderId),
    db.auditLog.findMany({
      where: { entityType: "ProductionOrder", entityId: orderId },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { name: true } } },
    }),
  ]);
  return { ...order, remaining: remainingOf(order), materials, batches, history };
}

/** Adds one more product to a plan that is still a draft or already active. */
export async function createOrder(actor: Actor, input: z.output<typeof createOrderInput>) {
  requireOwner(actor);
  const orderId = await inTransaction(async (tx) => {
    await lock(tx, "plan", input.productionPlanId);
    const plan = await tx.productionPlan.findUniqueOrThrow({ where: { id: input.productionPlanId } });
    if (plan.status !== "DRAFT" && plan.status !== "ACTIVE") throw conflict("PLAN_CLOSED", "This plan is closed. Create a new plan.");
    const order = await createOrderInside(tx, actor, plan.id, plan.status === "ACTIVE" ? "PLANNED" : "DRAFT", input);
    if (plan.status === "ACTIVE") await assertStockOrOverride(tx, plan.id, input.shortageOverrideReason);
    await writeAudit(tx, actor, "ORDER_CREATED", "ProductionOrder", order.id, { new: input });
    return order.id;
  });
  return getOrder(actor, orderId);
}

export async function updateOrder(actor: Actor, orderId: string, input: z.output<typeof updateOrderInput>) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "order", orderId);
    const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId }, include: { ingredients: true } });
    if (order.status === "COMPLETED" || order.status === "CANCELLED") throw conflict("ORDER_CLOSED", "A closed order cannot be changed.");
    const targetChanged = order.targetPackets !== input.targetPackets;
    if (targetChanged) {
      const issued = await tx.materialIssue.count({ where: { productionOrderId: orderId, status: "POSTED" } });
      if ((order.status !== "DRAFT" && order.status !== "PLANNED") || issued > 0) {
        throw conflict("TARGET_LOCKED", "The target cannot change after material was issued. Use extra packets or complete with a shortfall.");
      }
      // Recalculated from the order's own snapshot, not from the latest recipe.
      for (const ingredient of order.ingredients) {
        await tx.productionOrderIngredient.update({
          where: { id: ingredient.id },
          data: { totalRequiredBase: requiredQuantity(ingredient.recipeQuantityPerPacketBase, input.targetPackets).toFixed(4) },
        });
      }
    }
    const plannedStartAt = input.plannedStartAt ? parseLocalDateTime(input.plannedStartAt) : null;
    const plannedEndAt = input.plannedEndAt ? parseLocalDateTime(input.plannedEndAt) : null;
    if (plannedStartAt && plannedEndAt && plannedEndAt <= plannedStartAt) {
      throw invalid("INVALID_TIMES", "The planned end must be after the planned start.");
    }
    await tx.productionOrder.update({
      where: { id: orderId },
      data: {
        targetPackets: input.targetPackets,
        priority: input.priority,
        instructions: input.instructions,
        plannedStartAt,
        plannedEndAt,
        version: { increment: 1 },
      },
    });
    await writeAudit(tx, actor, "ORDER_UPDATED", "ProductionOrder", orderId, {
      old: { targetPackets: order.targetPackets, priority: order.priority, instructions: order.instructions },
      new: input,
    });
  });
  return getOrder(actor, orderId);
}

/** Replaces the assigned employees and teams. Earlier assignments stay on record as inactive. */
export async function assignEmployees(actor: Actor, orderId: string, input: z.output<typeof assignInput>) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lockTeams(tx, input.teamIds);
    await lock(tx, "order", orderId);
    const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId }, include: { assignments: true, teams: true } });
    if (order.status === "COMPLETED" || order.status === "CANCELLED") throw conflict("ORDER_CLOSED", "A closed order cannot be assigned.");
    const wanted = [...new Set(input.employeeIds)];
    const teamIds = [...new Set(input.teamIds)];
    const currentTeams = order.teams.map((t) => t.teamId);
    const current = order.assignments.filter((a) => a.isActive).map((a) => a.employeeId);
    const added = wanted.filter((employeeId) => !current.includes(employeeId));
    await assertActiveTeams(tx, teamIds.filter((teamId) => !currentTeams.includes(teamId)));
    const active = await tx.employee.count({ where: { id: { in: added }, status: "ACTIVE" } });
    if (active !== added.length) throw invalid("EMPLOYEE_INACTIVE", "Only active employees can be assigned.");
    await tx.productionOrderTeam.deleteMany({ where: { productionOrderId: orderId, teamId: { notIn: teamIds } } });
    await tx.productionOrderTeam.createMany({ data: teamIds.filter((teamId) => !currentTeams.includes(teamId)).map((teamId) => ({ productionOrderId: orderId, teamId })) });
    await syncAssignments(tx, actor, orderId, wanted, input.notes);
    await writeAudit(tx, actor, "ORDER_ASSIGNED", "ProductionOrder", orderId, { old: { employeeIds: current, teamIds: currentTeams }, new: { employeeIds: wanted, teamIds } });
  });
  return getOrder(actor, orderId);
}

/** Employees reach an order only through an active assignment; otherwise it does not exist for them. */
export async function assertAssigned(tx: Tx | typeof db, employeeId: string, orderId: string): Promise<void> {
  const assignment = await tx.productionAssignment.findFirst({
    where: { productionOrderId: orderId, employeeId, isActive: true, productionOrder: { status: { notIn: ["DRAFT", "CANCELLED"] } } },
  });
  if (!assignment) throw notFound("This production order");
}

export async function startProduction(actor: Actor, orderId: string): Promise<{ id: string; status: string }> {
  const employeeId = requireEmployee(actor);
  return inTransaction(async (tx) => {
    await lock(tx, "order", orderId);
    await assertAssigned(tx, employeeId, orderId);
    const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId } });
    if (order.status === "IN_PROGRESS") return { id: orderId, status: order.status };
    if (order.status === "PLANNED") {
      throw conflict("MATERIALS_NOT_ISSUED", "The ingredients have not been fully issued yet. Please ask the owner.");
    }
    assertTransition(order.status, "IN_PROGRESS");
    const updated = await tx.productionOrder.update({
      where: { id: orderId },
      data: { status: "IN_PROGRESS", actualStartAt: order.actualStartAt ?? new Date(), version: { increment: 1 } },
    });
    await writeAudit(tx, actor, order.actualStartAt ? "PRODUCTION_RESUMED" : "PRODUCTION_STARTED", "ProductionOrder", orderId, {
      old: { status: order.status },
      new: { status: updated.status },
    });
    return { id: orderId, status: updated.status };
  });
}

/** Documented exception: production may start although not every ingredient is fully issued. */
export async function authoriseMaterialException(actor: Actor, orderId: string, reasonText: string) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "order", orderId);
    const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId } });
    assertTransition(order.status, "MATERIALS_ISSUED");
    await tx.productionOrder.update({
      where: { id: orderId },
      data: {
        status: "MATERIALS_ISSUED",
        materialExceptionReason: reasonText,
        materialExceptionById: actor.userId,
        materialExceptionAt: new Date(),
        version: { increment: 1 },
      },
    });
    await writeAudit(tx, actor, "MATERIAL_EXCEPTION_AUTHORISED", "ProductionOrder", orderId, { old: { status: order.status }, new: { reason: reasonText } });
  });
  return getOrder(actor, orderId);
}

export async function authoriseOverproduction(actor: Actor, orderId: string, input: z.output<typeof overproductionInput>) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "order", orderId);
    const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId } });
    if (order.status === "COMPLETED" || order.status === "CANCELLED") throw conflict("ORDER_CLOSED", "This order is closed.");
    const used = Math.max(0, order.completedGoodPackets + order.rejectedPackets - order.targetPackets);
    if (input.extraPackets < used) throw conflict("ALREADY_PRODUCED", `${used} extra packets have already been reported.`);
    await tx.productionOrder.update({
      where: { id: orderId },
      data: { overproductionAllowance: input.extraPackets, version: { increment: 1 } },
    });
    await writeAudit(tx, actor, "OVERPRODUCTION_AUTHORISED", "ProductionOrder", orderId, {
      old: { extraPackets: order.overproductionAllowance },
      new: input,
    });
  });
  return getOrder(actor, orderId);
}

export async function completeOrder(actor: Actor, orderId: string, input: z.output<typeof completeInput>) {
  requireOwner(actor);
  const { productionPlanId } = await findOrder(orderId);
  await inTransaction(async (tx) => {
    await lock(tx, "plan", productionPlanId);
    await lock(tx, "order", orderId);
    const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId }, include: { ingredients: true } });
    if (order.status === "COMPLETED") return;
    if (!canComplete(order.status)) assertTransition(order.status, "COMPLETED");
    const waiting = await tx.productionReport.count({ where: { productionOrderId: orderId, status: "SUBMITTED" } });
    if (waiting > 0) {
      throw conflict("REPORTS_TO_REVIEW", `${waiting === 1 ? "1 report waits" : `${waiting} reports wait`} for your decision. Approve or reject before completing the order.`, { waiting });
    }
    const missing = order.targetPackets - order.completedGoodPackets;
    if (missing > 0 && !input.shortfallReason) {
      throw invalid("SHORTFALL_REASON_REQUIRED", `${missing} good packets are missing compared with the target. Please give the reason.`, { missing });
    }
    await settle(tx, actor, order, input.leftovers, `order:${orderId}:complete:v${order.version}`, "Counted when the order was completed");
    if (input.heldMaterial === "RETURN") await returnHeldMaterial(tx, actor, order, "complete", "Returned when the order was completed");
    await assertAllAccountedFor(tx, order);
    await tx.productionOrder.update({
      where: { id: orderId },
      data: {
        status: "COMPLETED",
        actualCompletedAt: new Date(),
        shortfallReason: missing > 0 ? input.shortfallReason : null,
        version: { increment: 1 },
      },
    });
    await refreshPlanStatus(tx, productionPlanId);
    await writeAudit(tx, actor, "ORDER_COMPLETED", "ProductionOrder", orderId, {
      old: { status: order.status },
      new: { good: order.completedGoodPackets, rejected: order.rejectedPackets, target: order.targetPackets, ...input },
    });
  });
  return getOrder(actor, orderId);
}

type OrderWithIngredients = { id: string; orderNumber: string; ingredients: { rawMaterialId: string; materialNameSnapshot: string; unitCodeSnapshot: string }[] };

/** Records what happened to material that no report accounts for. Returns the number of movements. */
async function settle(
  tx: Tx,
  actor: Actor,
  order: OrderWithIngredients,
  items: (z.output<typeof settleInput>["items"][number] & { wastageReason?: string | null })[],
  tag: string,
  notes: string,
): Promise<number> {
  const held = await heldBalances(tx, order.id);
  if (new Set(items.map((i) => i.rawMaterialId)).size !== items.length) throw invalid("DUPLICATE_INGREDIENT", "Each material can appear only once.");
  let moved = 0;
  for (const item of inLockOrder(items)) {
    const name = order.ingredients.find((i) => i.rawMaterialId === item.rawMaterialId)?.materialNameSnapshot ?? "Material";
    assertUsageWithinHeld(name, held.get(item.rawMaterialId) ?? ZERO, item);
    if (dec(item.wasted).greaterThan(0) && item.wastageReason === null) {
      throw invalid("WASTAGE_REASON_REQUIRED", `${name}: please say why material was wasted.`);
    }
    for (const [type, quantity] of [
      ["CONSUMPTION", item.consumed],
      ["RETURN_FROM_PRODUCTION", item.returned],
      ["WASTAGE", item.wasted],
    ] as const) {
      if (dec(quantity).isZero()) continue;
      moved++;
      await applyMaterialMovement(tx, actor.userId, {
        type,
        rawMaterialId: item.rawMaterialId,
        quantityBase: quantity,
        productionOrderId: order.id,
        referenceNumber: order.orderNumber,
        notes: type === "WASTAGE" ? item.wastageReason ?? notes : notes,
        key: `${tag}:${item.rawMaterialId}:${type}`,
      });
    }
  }
  return moved;
}

/** Allocated = used + returned + wasted, with nothing left in production. */
async function assertAllAccountedFor(tx: Tx, order: OrderWithIngredients): Promise<void> {
  const open = [...(await heldBalances(tx, order.id))].filter(([, quantity]) => quantity.greaterThan(0));
  if (open.length === 0) return;
  const list = open.map(([rawMaterialId, quantity]) => {
    const ingredient = order.ingredients.find((i) => i.rawMaterialId === rawMaterialId);
    return `${formatQuantity(quantity, ingredient?.unitCodeSnapshot ?? "")} ${ingredient?.materialNameSnapshot ?? "material"}`;
  });
  throw invalid("HELD_MATERIAL", `All material must be accounted for. Say whether this was used, returned or wasted: ${list.join(", ")}.`);
}

async function findOrder(orderId: string) {
  const order = await db.productionOrder.findUnique({ where: { id: orderId }, select: { productionPlanId: true } });
  if (!order) throw notFound("This production order");
  return order;
}

export async function reopenOrder(actor: Actor, orderId: string, reasonText: string) {
  requireOwner(actor);
  const { productionPlanId } = await findOrder(orderId);
  await inTransaction(async (tx) => {
    await lock(tx, "plan", productionPlanId);
    await lockTeams(tx, (await tx.productionOrderTeam.findMany({ where: { productionOrderId: orderId } })).map((t) => t.teamId));
    await lock(tx, "order", orderId);
    const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId } });
    const next = progressStatus(order.completedGoodPackets, order.rejectedPackets);
    assertReopen(order.status, next);
    await tx.productionOrder.update({
      where: { id: orderId },
      data: { status: next, actualCompletedAt: null, shortfallReason: null, version: { increment: 1 } },
    });
    // The members of a team may have changed while the order was closed.
    await syncAssignments(tx, actor, orderId);
    await refreshPlanStatus(tx, productionPlanId);
    await writeAudit(tx, actor, "ORDER_REOPENED", "ProductionOrder", orderId, {
      old: { status: order.status, shortfallReason: order.shortfallReason },
      new: { status: next, reason: reasonText },
    });
  });
  return getOrder(actor, orderId);
}

export async function cancelOrder(actor: Actor, orderId: string, input: z.output<typeof cancelOrderInput>) {
  requireOwner(actor);
  const { productionPlanId } = await findOrder(orderId);
  await inTransaction(async (tx) => {
    await lock(tx, "plan", productionPlanId);
    await cancelOrderInside(tx, actor, orderId, input.reason, input.returnMaterials);
    await refreshPlanStatus(tx, productionPlanId);
  });
  return getOrder(actor, orderId);
}

/** Owner correction for material that no report accounts for, at any time before completion. */
export async function settleHeldMaterial(actor: Actor, orderId: string, input: z.output<typeof settleInput>) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "order", orderId);
    const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId }, include: { ingredients: true } });
    const tag = `order:${orderId}:settle:${input.idempotencyKey ?? `v${order.version}`}`;
    if (await tx.materialStockMovement.findFirst({ where: { idempotencyKey: { startsWith: `${tag}:` } } })) return;
    const moved = await settle(tx, actor, order, input.items, tag, `Settled by owner: ${input.reason}`);
    if (moved === 0) throw invalid("NOTHING_TO_SETTLE", "Enter at least one quantity.");
    await tx.productionOrder.update({ where: { id: orderId }, data: { version: { increment: 1 } } });
    await writeAudit(tx, actor, "HELD_MATERIAL_SETTLED", "ProductionOrder", orderId, { new: input });
  });
  return getOrder(actor, orderId);
}
