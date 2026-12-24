import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { ZERO, dec } from "@/domain/decimal";
import type { Decimal } from "decimal.js";
import { conflict, invalid, notFound } from "@/domain/errors";
import { assertTransition, canCancel } from "@/domain/order-state";
import { aggregateRequirements, shortage, type MaterialRequirement, type OrderRequirement } from "@/domain/requirements";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { parseDate, parseLocalDateTime } from "@/lib/dates";
import { db, inTransaction, type Db, type Tx } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import {
  dateFilter, dateOnly, enumFilter, id, idempotencyKey, optionalLocalDateTime, optionalText, pageQuery, positivePackets,
} from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { nextDocumentNumber } from "@/modules/numbering/service";
import { cancelOrderInside } from "@/modules/production-orders/cancel";
import { snapshotProduct } from "@/modules/production-orders/snapshot";
import { assertActiveTeams, lockTeams, syncAssignments } from "@/modules/teams/assign";
import { createOnce } from "@/services/idempotency";
import { lock } from "@/services/locks";
import { issuedQuantities, usableBalances } from "@/services/material-stock.service";

export const PRIORITIES = ["LOW", "NORMAL", "HIGH"] as const;
export const orderFields = {
  productId: id,
  targetPackets: positivePackets,
  priority: z.enum(PRIORITIES).default("NORMAL"),
  instructions: optionalText(),
  plannedStartAt: optionalLocalDateTime,
  plannedEndAt: optionalLocalDateTime,
  employeeIds: z.array(id).max(50).default([]),
  /** Every active member of these teams gets the order too. */
  teamIds: z.array(id).max(20).default([]),
};
export const planOrderInput = z.object(orderFields);
export const planInput = z.object({
  productionDate: dateOnly,
  title: optionalText(120),
  notes: optionalText(),
  orders: z.array(planOrderInput).min(1, "Add at least one product.").max(50),
});
export const createPlanInput = planInput.extend({ idempotencyKey });
export const previewInput = z.object({
  orders: z.array(z.object({ productId: id, targetPackets: positivePackets })).max(50),
});
export const activatePlanInput = z.object({ shortageOverrideReason: optionalText(500) });
export const PLAN_STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "CANCELLED"] as const;
export const planQuery = z.object({ ...pageQuery, status: enumFilter(PLAN_STATUSES), from: dateFilter, to: dateFilter });

export type PlanRequirement = MaterialRequirement & {
  /** Still to be issued to orders outside this plan. Information only. */
  neededElsewhere: Decimal;
};

/** Combined needs of the given rows compared with usable stock, plus demand from other open orders. */
async function compareWithStock(client: Db, rows: OrderRequirement[], excludePlanId?: string): Promise<PlanRequirement[]> {
  const materialIds = [...new Set(rows.map((row) => row.rawMaterialId))];
  const [stock, others] = await Promise.all([
    usableBalances(client, materialIds),
    client.productionOrderIngredient.findMany({
      where: {
        rawMaterialId: { in: materialIds },
        productionOrder: { status: { in: ["PLANNED", "MATERIALS_ISSUED"] }, productionPlanId: excludePlanId ? { not: excludePlanId } : undefined },
      },
      select: { productionOrderId: true, rawMaterialId: true, totalRequiredBase: true },
    }),
  ]);
  const issued = await issuedQuantities(client, [...new Set(others.map((o) => o.productionOrderId))]);
  const elsewhere = new Map<string, Decimal>();
  for (const other of others) {
    const open = shortage(other.totalRequiredBase, issued.get(`${other.productionOrderId}:${other.rawMaterialId}`) ?? ZERO);
    elsewhere.set(other.rawMaterialId, (elsewhere.get(other.rawMaterialId) ?? ZERO).plus(open));
  }
  return aggregateRequirements(rows, stock).map((row) => ({ ...row, neededElsewhere: elsewhere.get(row.rawMaterialId) ?? ZERO }));
}

export async function planRequirements(client: Db, planId: string): Promise<PlanRequirement[]> {
  const orders = await client.productionOrder.findMany({
    where: { productionPlanId: planId, status: { not: "CANCELLED" } },
    orderBy: { orderNumber: "asc" },
    include: { ingredients: true },
  });
  const issued = await issuedQuantities(client, orders.map((o) => o.id));
  const rows = orders.flatMap((order) =>
    order.ingredients.map((ingredient) => ({
      orderId: order.id,
      label: order.productNameSnapshot,
      rawMaterialId: ingredient.rawMaterialId,
      materialName: ingredient.materialNameSnapshot,
      unitCode: ingredient.unitCodeSnapshot,
      requiredBase: ingredient.totalRequiredBase,
      // A finished order needs nothing more, even if less was issued than planned.
      issuedBase:
        order.status === "COMPLETED"
          ? ingredient.totalRequiredBase
          : issued.get(`${order.id}:${ingredient.rawMaterialId}`) ?? ZERO,
    })),
  );
  return compareWithStock(client, rows, planId);
}

/** Live calculation while the owner is still filling in the plan. Saves nothing. */
export async function previewRequirements(actor: Actor, input: z.output<typeof previewInput>, excludePlanId?: string) {
  requireOwner(actor);
  const rows: OrderRequirement[] = [];
  for (const [index, order] of input.orders.entries()) {
    const snapshot = await snapshotProduct(db, order.productId, order.targetPackets);
    for (const ingredient of snapshot.ingredients) {
      rows.push({
        orderId: String(index),
        label: snapshot.productNameSnapshot,
        rawMaterialId: ingredient.rawMaterialId,
        materialName: ingredient.materialNameSnapshot,
        unitCode: ingredient.unitCodeSnapshot,
        requiredBase: ingredient.totalRequiredBase,
      });
    }
  }
  return compareWithStock(db, rows, excludePlanId);
}

export async function listPlans(actor: Actor, query: Partial<z.output<typeof planQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.ProductionPlanWhereInput = {
    status: query.status,
    productionDate: { gte: query.from ? parseDate(query.from) : undefined, lte: query.to ? parseDate(query.to) : undefined },
  };
  const [rows, total] = await Promise.all([
    db.productionPlan.findMany({
      where,
      orderBy: [{ productionDate: "desc" }, { createdAt: "desc" }],
      skip,
      take,
      include: {
        orders: {
          where: { status: { not: "CANCELLED" } },
          select: { targetPackets: true, completedGoodPackets: true, productNameSnapshot: true },
        },
      },
    }),
    db.productionPlan.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function getPlan(actor: Actor, planId: string) {
  requireOwner(actor);
  const plan = await db.productionPlan.findUnique({
    where: { id: planId },
    include: {
      createdBy: { select: { name: true } },
      orders: {
        orderBy: { orderNumber: "asc" },
        include: {
          recipeVersion: { select: { id: true, versionNumber: true, status: true } },
          ingredients: { orderBy: { sequence: "asc" } },
          assignments: { where: { isActive: true }, include: { employee: { select: { id: true, fullName: true } } } },
          teams: { include: { team: { select: { id: true, teamName: true } } }, orderBy: { team: { teamName: "asc" } } },
        },
      },
    },
  });
  if (!plan) throw notFound("This production plan");
  return { ...plan, requirements: await planRequirements(db, planId) };
}

function plannedTimes(input: { plannedStartAt: string | null; plannedEndAt: string | null }) {
  const plannedStartAt = input.plannedStartAt ? parseLocalDateTime(input.plannedStartAt) : null;
  const plannedEndAt = input.plannedEndAt ? parseLocalDateTime(input.plannedEndAt) : null;
  if (plannedStartAt && plannedEndAt && plannedEndAt <= plannedStartAt) {
    throw invalid("INVALID_TIMES", "The planned end must be after the planned start.");
  }
  return { plannedStartAt, plannedEndAt };
}

async function assertActiveEmployees(client: Db, employeeIds: string[]) {
  const wanted = [...new Set(employeeIds)];
  const found = await client.employee.count({ where: { id: { in: wanted }, status: "ACTIVE" } });
  if (found !== wanted.length) throw invalid("EMPLOYEE_INACTIVE", "Only active employees can be assigned.");
  return wanted;
}

/** Creates one order with its recipe snapshot and assignments. */
export async function createOrderInside(
  tx: Tx,
  actor: Actor,
  planId: string,
  status: "DRAFT" | "PLANNED",
  input: z.output<typeof planOrderInput>,
) {
  const { ingredients, ...snapshot } = await snapshotProduct(tx, input.productId, input.targetPackets);
  const employeeIds = await assertActiveEmployees(tx, input.employeeIds);
  const teamIds = [...new Set(input.teamIds)];
  await lockTeams(tx, teamIds);
  await assertActiveTeams(tx, teamIds);
  const order = await tx.productionOrder.create({
    data: {
      ...snapshot,
      ...plannedTimes(input),
      orderNumber: await nextDocumentNumber(tx, "ORD"),
      productionPlanId: planId,
      priority: input.priority,
      instructions: input.instructions,
      status,
      createdById: actor.userId,
      ingredients: { create: ingredients },
      teams: { create: teamIds.map((teamId) => ({ teamId })) },
    },
  });
  await syncAssignments(tx, actor, order.id, employeeIds);
  return order;
}

export async function createPlan(actor: Actor, input: z.output<typeof createPlanInput>) {
  requireOwner(actor);
  const { id: planId } = await createOnce(
    input.idempotencyKey,
    actor.userId,
    async (key) => {
      const found = await db.productionPlan.findUnique({ where: { idempotencyKey: key } });
      return found && { id: found.id, ownerId: found.createdById };
    },
    () =>
      inTransaction(async (tx) => {
        const plan = await tx.productionPlan.create({
          data: {
            planNumber: await nextDocumentNumber(tx, "PLAN"),
            productionDate: parseDate(input.productionDate),
            title: input.title,
            notes: input.notes,
            createdById: actor.userId,
            idempotencyKey: input.idempotencyKey ?? null,
          },
        });
        for (const order of input.orders) await createOrderInside(tx, actor, plan.id, "DRAFT", order);
        await writeAudit(tx, actor, "PLAN_CREATED", "ProductionPlan", plan.id, { new: { planNumber: plan.planNumber, orders: input.orders } });
        return { id: plan.id, ownerId: actor.userId };
      }),
  );
  return getPlan(actor, planId);
}

/** Replaces the whole draft. Orders are snapshotted again, so they pick up newer recipes. */
export async function updatePlan(actor: Actor, planId: string, input: z.output<typeof planInput>) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "plan", planId);
    const plan = await tx.productionPlan.findUniqueOrThrow({ where: { id: planId } });
    if (plan.status !== "DRAFT") throw conflict("NOT_EDITABLE", "Only a draft plan can be edited. Change its orders individually.");
    await lockTeams(tx, input.orders.flatMap((order) => order.teamIds));
    await tx.productionOrder.deleteMany({ where: { productionPlanId: planId, status: "DRAFT" } });
    await tx.productionPlan.update({
      where: { id: planId },
      data: { productionDate: parseDate(input.productionDate), title: input.title, notes: input.notes },
    });
    for (const order of input.orders) await createOrderInside(tx, actor, planId, "DRAFT", order);
    await writeAudit(tx, actor, "PLAN_UPDATED", "ProductionPlan", planId, { new: { productionDate: input.productionDate, orders: input.orders } });
  });
  return getPlan(actor, planId);
}

/** Refuses to continue with a shortage unless the owner gives a reason. */
export async function assertStockOrOverride(client: Db, planId: string, overrideReason: string | null): Promise<void> {
  if (overrideReason) return;
  const short = (await planRequirements(client, planId)).filter((row) => row.shortage.greaterThan(0));
  if (short.length > 0) {
    throw conflict(
      "STOCK_SHORTAGE",
      `Not enough stock for: ${short.map((row) => row.materialName).join(", ")}. Buy more, lower the targets, or give a reason to continue.`,
      short.map((row) => ({ rawMaterialId: row.rawMaterialId, material: row.materialName, shortage: row.shortage.toString() })),
    );
  }
}

export async function activatePlan(actor: Actor, planId: string, overrideReason: string | null = null) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "plan", planId);
    const plan = await tx.productionPlan.findUniqueOrThrow({ where: { id: planId }, include: { orders: true } });
    if (plan.status === "ACTIVE") return;
    if (plan.status !== "DRAFT") throw conflict("INVALID_STATUS_CHANGE", "Only a draft plan can be activated.");
    const orders = plan.orders.filter((order) => order.status === "DRAFT");
    if (orders.length === 0) throw invalid("EMPTY_PLAN", "Add at least one product before activating the plan.");
    await assertStockOrOverride(tx, planId, overrideReason);
    for (const order of orders) assertTransition(order.status, "PLANNED");
    await tx.productionOrder.updateMany({
      where: { productionPlanId: planId, status: "DRAFT" },
      data: { status: "PLANNED", version: { increment: 1 } },
    });
    await tx.productionPlan.update({ where: { id: planId }, data: { status: "ACTIVE", shortageOverrideReason: overrideReason } });
    await writeAudit(tx, actor, "PLAN_ACTIVATED", "ProductionPlan", planId, { new: { orders: orders.length, shortageOverrideReason: overrideReason } });
  });
  return getPlan(actor, planId);
}

export async function cancelPlan(actor: Actor, planId: string, reason: string) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "plan", planId);
    const plan = await tx.productionPlan.findUniqueOrThrow({ where: { id: planId }, include: { orders: { orderBy: { id: "asc" } } } });
    if (plan.status === "CANCELLED") return;
    if (plan.status === "COMPLETED") throw conflict("INVALID_STATUS_CHANGE", "A completed plan cannot be cancelled.");
    const open = plan.orders.filter((order) => order.status !== "CANCELLED");
    const started = open.filter((order) => !canCancel(order.status));
    if (started.length > 0) {
      throw conflict("PRODUCTION_STARTED", `Production has started for ${started.map((o) => o.orderNumber).join(", ")}. Complete those orders instead.`);
    }
    for (const order of open) await cancelOrderInside(tx, actor, order.id, reason, false);
    await tx.productionPlan.update({ where: { id: planId }, data: { status: "CANCELLED" } });
    await writeAudit(tx, actor, "PLAN_CANCELLED", "ProductionPlan", planId, { old: { status: plan.status }, new: { reason } });
  });
  return getPlan(actor, planId);
}

/** Closes the plan when its last open order is finished, and reopens it when one is reopened. */
export async function refreshPlanStatus(tx: Tx, planId: string): Promise<void> {
  const plan = await tx.productionPlan.findUniqueOrThrow({ where: { id: planId }, include: { orders: { select: { status: true } } } });
  if (plan.status !== "ACTIVE" && plan.status !== "COMPLETED") return;
  const statuses = plan.orders.map((order) => order.status);
  const allClosed = statuses.every((status) => status === "COMPLETED" || status === "CANCELLED");
  const next = !allClosed ? "ACTIVE" : statuses.includes("COMPLETED") ? "COMPLETED" : "CANCELLED";
  if (next !== plan.status) await tx.productionPlan.update({ where: { id: planId }, data: { status: next } });
}

export const hasShortage = (rows: PlanRequirement[]) => rows.some((row) => dec(row.shortage).greaterThan(0));
