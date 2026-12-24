import { remainingPackets } from "@/domain/production";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { parseDate, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { expiringBatches } from "@/modules/material-batches/service";
import { lowStockMaterials, materialLedger } from "@/modules/raw-materials/service";

const OPEN = ["PLANNED", "MATERIALS_ISSUED", "IN_PROGRESS", "PARTIALLY_COMPLETED"] as const;

/** Production and handover figures are for `date`; stock figures are always current. */
export async function ownerDashboard(actor: Actor, date: string = today()) {
  requireOwner(actor);
  const day = parseDate(date);
  const [orders, overdue, materials, lowStock, finishedTotal, handover, finished, purchases, movements, completed, awaitingReview, batches] = await Promise.all([
    db.productionOrder.findMany({
      where: { productionPlan: { productionDate: day }, status: { notIn: ["DRAFT", "CANCELLED"] } },
      orderBy: [{ priority: "desc" }, { orderNumber: "asc" }],
      include: {
        teams: { orderBy: { team: { teamName: "asc" } }, select: { team: { select: { id: true, teamName: true } } } },
        assignments: { where: { isActive: true }, include: { employee: { select: { id: true, fullName: true } } } },
        _count: { select: { reports: { where: { status: "SUBMITTED" } } } },
      },
    }),
    db.productionOrder.count({ where: { productionPlan: { productionDate: { lt: day } }, status: { in: [...OPEN] } } }),
    db.rawMaterial.count({ where: { isActive: true } }),
    lowStockMaterials(actor),
    db.finishedGoodsBalance.aggregate({ _sum: { availablePackets: true, heldPackets: true } }),
    db.salesHandoverItem.aggregate({ where: { salesHandover: { handoverDate: day, status: "CONFIRMED" } }, _sum: { quantityPackets: true } }),
    db.finishedGoodsBalance.findMany({
      where: { availablePackets: { gt: 0 } }, orderBy: [{ availablePackets: "desc" }, { product: { productName: "asc" } }], take: 8,
      select: { productId: true, availablePackets: true, product: { select: { productName: true } } },
    }),
    db.purchase.findMany({
      where: { status: "POSTED" }, orderBy: { postedAt: "desc" }, take: 5,
      include: { supplier: { select: { supplierName: true } }, _count: { select: { items: true } } },
    }),
    materialLedger(actor, { pageSize: 6 }),
    db.productionOrder.findMany({ where: { status: "COMPLETED" }, orderBy: { actualCompletedAt: "desc" }, take: 5 }),
    db.productionReport.findMany({
      where: { status: "SUBMITTED" }, orderBy: { submittedAt: "asc" }, take: 6,
      include: { employee: { select: { fullName: true } }, productionOrder: { select: { id: true, orderNumber: true, productNameSnapshot: true } } },
    }),
    expiringBatches(actor),
  ]);

  const schedule = orders.map((order) => ({
    ...order,
    reportsToReview: order._count.reports,
    remaining: order.status === "COMPLETED" ? 0 : remainingPackets({ target: order.targetPackets, good: order.completedGoodPackets, rejected: order.rejectedPackets }),
  }));

  const perEmployee = new Map<string, { id: string; name: string; orders: number; completed: number; target: number; good: number }>();
  for (const order of schedule) {
    for (const { employee } of order.assignments) {
      const row = perEmployee.get(employee.id) ?? { id: employee.id, name: employee.fullName, orders: 0, completed: 0, target: 0, good: 0 };
      row.orders += 1;
      row.completed += order.status === "COMPLETED" ? 1 : 0;
      row.target += order.targetPackets;
      row.good += order.completedGoodPackets;
      perEmployee.set(employee.id, row);
    }
  }

  return {
    date,
    cards: {
      materials,
      lowStock: lowStock.length,
      orders: schedule.length,
      inProgress: schedule.filter((o) => o.status === "IN_PROGRESS" || o.status === "PARTIALLY_COMPLETED").length,
      completed: schedule.filter((o) => o.status === "COMPLETED").length,
      pendingPackets: schedule.reduce((total, o) => total + o.remaining, 0),
      finishedPackets: finishedTotal._sum.availablePackets ?? 0,
      waitingPackets: finishedTotal._sum.heldPackets ?? 0,
      handedOver: handover._sum.quantityPackets ?? 0,
    },
    overdue,
    schedule,
    employees: [...perEmployee.values()].sort((a, b) => a.name.localeCompare(b.name)),
    lowStock,
    finished: finished.map((row) => ({ productId: row.productId, productName: row.product.productName, available: row.availablePackets })),
    purchases,
    movements: movements.rows,
    completed,
    awaitingReview,
    batches,
  };
}
