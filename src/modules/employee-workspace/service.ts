import { notFound } from "@/domain/errors";
import { remainingPackets } from "@/domain/production";
import { requireEmployee, type Actor } from "@/lib/auth/actor";
import { dateString, parseDate, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { orderMaterials } from "@/modules/production-orders/service";
import { orderBatchUsage } from "@/services/material-stock.service";

/** Only what production workers need. Prices and store balances are never selected. */
const card = {
  id: true,
  orderNumber: true,
  productNameSnapshot: true,
  targetPackets: true,
  completedGoodPackets: true,
  rejectedPackets: true,
  status: true,
  priority: true,
  plannedStartAt: true,
  plannedEndAt: true,
  productionPlan: { select: { productionDate: true } },
} as const;

const withRemaining = <T extends { targetPackets: number; completedGoodPackets: number; rejectedPackets: number }>(order: T) => ({
  ...order,
  remaining: remainingPackets({ target: order.targetPackets, good: order.completedGoodPackets, rejected: order.rejectedPackets }),
});

/** Open orders first by date; finished ones only on request. */
export async function myOrders(actor: Actor, scope: "open" | "done" = "open") {
  const employeeId = requireEmployee(actor);
  const orders = await db.productionOrder.findMany({
    where: {
      assignments: { some: { employeeId, isActive: true } },
      status: scope === "open" ? { in: ["PLANNED", "MATERIALS_ISSUED", "IN_PROGRESS", "PARTIALLY_COMPLETED"] } : "COMPLETED",
    },
    orderBy: [{ productionPlan: { productionDate: scope === "open" ? "asc" : "desc" } }, { priority: "desc" }, { orderNumber: "asc" }],
    take: 100,
    select: card,
  });
  return orders.map(withRemaining);
}

export async function myDashboard(actor: Actor) {
  const employeeId = requireEmployee(actor);
  const date = today();
  const [orders, reportsToday, drafts] = await Promise.all([
    myOrders(actor),
    db.productionReport.aggregate({
      where: { employeeId, reportDate: parseDate(date), status: { in: ["SUBMITTED", "APPROVED"] } },
      _sum: { goodPacketsProduced: true, rejectedPackets: true },
    }),
    db.productionReport.count({ where: { employeeId, status: "DRAFT", productionOrder: { status: { in: ["IN_PROGRESS", "PARTIALLY_COMPLETED"] } } } }),
  ]);
  return {
    // Unfinished work from earlier days stays on today's list.
    today: orders.filter((o) => dateString(o.productionPlan.productionDate) <= date),
    upcoming: orders.filter((o) => dateString(o.productionPlan.productionDate) > date),
    goodToday: reportsToday._sum.goodPacketsProduced ?? 0,
    rejectedToday: reportsToday._sum.rejectedPackets ?? 0,
    drafts,
  };
}

/** The complete production sheet, always with the recipe version frozen on the order. */
export async function myOrder(actor: Actor, orderId: string) {
  const employeeId = requireEmployee(actor);
  const order = await db.productionOrder.findFirst({
    where: { id: orderId, status: { notIn: ["DRAFT", "CANCELLED"] }, assignments: { some: { employeeId, isActive: true } } },
    select: {
      ...card,
      instructions: true,
      packetSizeSnapshot: true,
      packetUnitCodeSnapshot: true,
      overproductionAllowance: true,
      actualStartAt: true,
      recipeVersion: {
        select: { versionNumber: true, preparationInstructions: true, mixingInstructions: true, packagingInstructions: true },
      },
      // Names only: what a colleague reported is between them and the owner.
      assignments: { where: { isActive: true, employeeId: { not: employeeId } }, orderBy: { employee: { fullName: "asc" } }, select: { employee: { select: { fullName: true } } } },
      reports: {
        where: { employeeId },
        orderBy: { createdAt: "desc" },
        include: { materials: true, replacesReport: { select: { reportNumber: true } }, replacedBy: { select: { reportNumber: true } } },
      },
    },
  });
  if (!order) throw notFound("This production order");
  const [materials, batches] = await Promise.all([orderMaterials(orderId), orderBatchUsage(db, orderId)]);
  const { assignments, ...rest } = order;
  return {
    ...withRemaining(rest),
    colleagues: assignments.map((a) => a.employee.fullName),
    // The store balance is owner information.
    materials: materials.map((m) => ({
      rawMaterialId: m.rawMaterialId,
      materialName: m.materialName,
      unitCode: m.unitCode,
      preparationNotes: m.preparationNotes,
      perPacket: m.perPacket,
      required: m.required,
      issued: m.issued,
      consumed: m.consumed,
      returned: m.returned,
      wasted: m.wasted,
      held: m.held,
      fullyIssued: m.remainingToIssue.isZero(),
      /** Which bags to use, first the one to use first. */
      batches: batches.filter((b) => b.rawMaterialId === m.rawMaterialId).map((b) => ({ batchNumber: b.batchNumber, expiryDate: b.expiryDate, held: b.held })),
    })),
  };
}
