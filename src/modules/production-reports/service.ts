import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { ZERO, dec } from "@/domain/decimal";
import { conflict, invalid, notFound } from "@/domain/errors";
import { canReport, progressStatus } from "@/domain/order-state";
import { assertUsageWithinHeld, assertWithinTarget } from "@/domain/production";
import { requireEmployee, requireOwner, type Actor } from "@/lib/auth/actor";
import { parseDate, today } from "@/lib/dates";
import { db, inTransaction, type Tx } from "@/lib/db";
import { pageArgs, type PageInput } from "@/lib/pagination";
import { id, idempotencyKey, nonNegativeQuantity, optionalId, optionalText, packetCount, reason } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { nextDocumentNumber } from "@/modules/numbering/service";
import { assertAssigned } from "@/modules/production-orders/service";
import { applyFinishedGoodsMovement, releaseReportPackets, reverseFinishedGoodsMovements } from "@/services/finished-goods-stock.service";
import { createOnce } from "@/services/idempotency";
import { lock } from "@/services/locks";
import { applyMaterialMovement, heldBalances, inLockOrder, reverseMaterialMovements } from "@/services/material-stock.service";

/** Material quantities are in the material's base unit (g, ml or pc). */
const materialInput = z.object({
  rawMaterialId: id,
  consumed: nonNegativeQuantity.default("0"),
  returned: nonNegativeQuantity.default("0"),
  wasted: nonNegativeQuantity.default("0"),
  wastageReason: optionalText(300),
  notes: optionalText(300),
});
export const reportInput = z.object({
  goodPackets: packetCount.default(0),
  rejectedPackets: packetCount.default(0),
  notes: optionalText(),
  materials: z.array(materialInput).max(60).default([]),
  /** false keeps a draft that has no effect on stock or progress. */
  submit: z.boolean().default(false),
});
export const createReportInput = reportInput.extend({
  /** The rejected report that this one corrects. */
  replacesReportId: optionalId,
  idempotencyKey,
});
export const rejectInput = z.object({ reason });
export const approveInput = z.object({ notes: optionalText(500) });

const full = {
  employee: { select: { id: true, fullName: true } },
  reviewedBy: { select: { name: true } },
  replacesReport: { select: { id: true, reportNumber: true } },
  replacedBy: { select: { id: true, reportNumber: true, status: true } },
  productionOrder: { select: { id: true, orderNumber: true, productNameSnapshot: true, targetPackets: true, status: true } },
  materials: { include: { rawMaterial: { select: { materialName: true, baseUnit: { select: { code: true } } } } } },
} satisfies Prisma.ProductionReportInclude;

async function getReport(reportId: string) {
  const report = await db.productionReport.findUnique({ where: { id: reportId }, include: full });
  if (!report) throw notFound("This production report");
  return report;
}

/** Owners see every report of an order; employees only their own. */
export async function listOrderReports(actor: Actor, orderId: string) {
  if (actor.role === "OWNER") {
    return db.productionReport.findMany({
      where: { productionOrderId: orderId, status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" }, include: full,
    });
  }
  const employeeId = requireEmployee(actor);
  await assertAssigned(db, employeeId, orderId);
  return db.productionReport.findMany({ where: { productionOrderId: orderId, employeeId }, orderBy: { createdAt: "desc" }, include: full });
}

export async function reportsAwaitingReview(actor: Actor, take = 10) {
  requireOwner(actor);
  return db.productionReport.findMany({ where: { status: "SUBMITTED" }, orderBy: { submittedAt: "asc" }, take, include: full });
}

export async function myReports(actor: Actor, query: PageInput = {}) {
  const employeeId = requireEmployee(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where = { employeeId };
  const [rows, total] = await Promise.all([
    db.productionReport.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: full }),
    db.productionReport.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

async function buildMaterials(tx: Tx, orderId: string, materials: z.output<typeof materialInput>[]) {
  const ingredients = await tx.productionOrderIngredient.findMany({ where: { productionOrderId: orderId } });
  const seen = new Set<string>();
  return materials
    .filter((m) => !(dec(m.consumed).isZero() && dec(m.returned).isZero() && dec(m.wasted).isZero()))
    .map((m) => {
      const ingredient = ingredients.find((i) => i.rawMaterialId === m.rawMaterialId);
      if (!ingredient) throw invalid("NOT_AN_INGREDIENT", "A material in this report is not part of the order.");
      if (seen.has(m.rawMaterialId)) throw invalid("DUPLICATE_INGREDIENT", `${ingredient.materialNameSnapshot} is listed twice.`);
      seen.add(m.rawMaterialId);
      return {
        rawMaterialId: m.rawMaterialId,
        actualConsumedBase: m.consumed,
        returnedBase: m.returned,
        wastedBase: m.wasted,
        wastageReason: m.wastageReason,
        notes: m.notes,
      };
    });
}

export async function createReport(actor: Actor, orderId: string, input: z.output<typeof createReportInput>) {
  const employeeId = requireEmployee(actor);
  const { id: reportId } = await createOnce(
    input.idempotencyKey,
    employeeId,
    async (key) => {
      const found = await db.productionReport.findUnique({ where: { idempotencyKey: key } });
      return found && { id: found.id, ownerId: found.employeeId };
    },
    () =>
      inTransaction(async (tx) => {
        await lock(tx, "order", orderId);
        await assertAssigned(tx, employeeId, orderId);
        const order = await tx.productionOrder.findUniqueOrThrow({ where: { id: orderId } });
        assertReportable(order.status);
        if (input.replacesReportId) await assertCorrectable(tx, input.replacesReportId, orderId, employeeId);
        const report = await tx.productionReport.create({
          data: {
            reportNumber: await nextDocumentNumber(tx, "REP"),
            productionOrderId: orderId,
            employeeId,
            reportDate: parseDate(today()),
            goodPacketsProduced: input.goodPackets,
            rejectedPackets: input.rejectedPackets,
            notes: input.notes,
            replacesReportId: input.replacesReportId,
            idempotencyKey: input.idempotencyKey ?? null,
            materials: { create: await buildMaterials(tx, orderId, input.materials) },
          },
        });
        if (input.submit) await submitInside(tx, actor, report.id);
        return { id: report.id, ownerId: employeeId };
      }),
  );
  return getReport(reportId);
}

/** Only the employee's own rejected report of the same order can be corrected, and only once. */
async function assertCorrectable(tx: Tx, reportId: string, orderId: string, employeeId: string): Promise<void> {
  const rejected = await tx.productionReport.findFirst({ where: { id: reportId, productionOrderId: orderId, employeeId }, include: { replacedBy: true } });
  if (!rejected) throw notFound("The report to correct");
  if (rejected.status !== "REJECTED") throw conflict("NOT_REJECTED", "Only a rejected report can be corrected.");
  if (rejected.replacedBy) {
    throw conflict("ALREADY_CORRECTED", `${rejected.reportNumber} already has a correction: ${rejected.replacedBy.reportNumber}${rejected.replacedBy.status === "DRAFT" ? ", still a draft" : ""}.`);
  }
}

function assertReportable(status: Parameters<typeof canReport>[0]): void {
  if (status === "COMPLETED") throw conflict("ORDER_COMPLETED", "This order is already completed. No more reports can be added.");
  if (!canReport(status)) throw conflict("NOT_STARTED", "Start production before reporting progress.");
}

/** Loads a report that belongs to this employee; anyone else's does not exist for them. */
async function ownReport(actor: Actor, reportId: string) {
  const employeeId = requireEmployee(actor);
  const report = await db.productionReport.findFirst({ where: { id: reportId, employeeId } });
  if (!report) throw notFound("This production report");
  return { ...report, employeeId };
}

export async function updateReport(actor: Actor, reportId: string, input: z.output<typeof reportInput>) {
  const { productionOrderId, employeeId } = await ownReport(actor, reportId);
  await inTransaction(async (tx) => {
    await lock(tx, "order", productionOrderId);
    await lock(tx, "report", reportId);
    await assertAssigned(tx, employeeId, productionOrderId);
    const report = await tx.productionReport.findUniqueOrThrow({ where: { id: reportId } });
    if (report.status !== "DRAFT") throw conflict("REPORT_SUBMITTED", "A submitted report cannot be changed. Ask the owner to reject it first.");
    const materials = await buildMaterials(tx, productionOrderId, input.materials);
    await tx.productionReportMaterial.deleteMany({ where: { productionReportId: reportId } });
    await tx.productionReport.update({
      where: { id: reportId },
      data: {
        goodPacketsProduced: input.goodPackets,
        rejectedPackets: input.rejectedPackets,
        notes: input.notes,
        reportDate: parseDate(today()),
        materials: { create: materials },
      },
    });
    if (input.submit) await submitInside(tx, actor, reportId);
  });
  return getReport(reportId);
}

export async function submitReport(actor: Actor, reportId: string) {
  const { productionOrderId, employeeId } = await ownReport(actor, reportId);
  await inTransaction(async (tx) => {
    await lock(tx, "order", productionOrderId);
    await assertAssigned(tx, employeeId, productionOrderId);
    await submitInside(tx, actor, reportId);
  });
  return getReport(reportId);
}

/**
 * Posts one production increment: consumption, returns, wastage, finished packets and order
 * progress succeed or fail together. The packets are held until the owner approves the report.
 * The caller must hold the order lock.
 */
async function submitInside(tx: Tx, actor: Actor, reportId: string): Promise<void> {
  await lock(tx, "report", reportId);
  const report = await tx.productionReport.findUniqueOrThrow({ where: { id: reportId }, include: { materials: true, productionOrder: { include: { ingredients: true } } } });
  if (report.status === "SUBMITTED" || report.status === "APPROVED") return; // A repeated request changes nothing.
  if (report.status === "REJECTED") throw conflict("REPORT_REJECTED", "A rejected report cannot be submitted again. Create a new one.");
  const order = report.productionOrder;
  assertReportable(order.status);
  if (report.goodPacketsProduced + report.rejectedPackets === 0 && report.materials.length === 0) {
    throw invalid("EMPTY_REPORT", "Enter the packets made or the material used, returned or wasted.");
  }
  assertWithinTarget(
    { target: order.targetPackets, good: order.completedGoodPackets, rejected: order.rejectedPackets },
    { good: report.goodPacketsProduced, rejected: report.rejectedPackets },
    order.overproductionAllowance,
  );

  const held = await heldBalances(tx, order.id);
  for (const material of inLockOrder(report.materials)) {
    const name = order.ingredients.find((i) => i.rawMaterialId === material.rawMaterialId)?.materialNameSnapshot ?? "Material";
    assertUsageWithinHeld(name, held.get(material.rawMaterialId) ?? ZERO, {
      consumed: material.actualConsumedBase,
      returned: material.returnedBase,
      wasted: material.wastedBase,
    });
    if (dec(material.wastedBase).greaterThan(0) && !material.wastageReason) {
      throw invalid("WASTAGE_REASON_REQUIRED", `${name}: please say why material was wasted.`);
    }
    for (const [type, quantity] of [
      ["CONSUMPTION", material.actualConsumedBase],
      ["RETURN_FROM_PRODUCTION", material.returnedBase],
      ["WASTAGE", material.wastedBase],
    ] as const) {
      if (dec(quantity).isZero()) continue;
      await applyMaterialMovement(tx, actor.userId, {
        type,
        rawMaterialId: material.rawMaterialId,
        quantityBase: quantity,
        productionOrderId: order.id,
        productionReportId: reportId,
        referenceNumber: report.reportNumber,
        notes: type === "WASTAGE" ? material.wastageReason : material.notes,
        key: `report:${reportId}:${material.rawMaterialId}:${type}`,
      });
    }
  }
  if (report.goodPacketsProduced > 0) {
    await applyFinishedGoodsMovement(tx, actor.userId, {
      type: "PRODUCTION_RECEIPT",
      productId: order.productId,
      packets: report.goodPacketsProduced,
      productionOrderId: order.id,
      productionReportId: reportId,
      referenceNumber: report.reportNumber,
      key: `report:${reportId}:receipt`,
    });
  }

  const good = order.completedGoodPackets + report.goodPacketsProduced;
  const rejected = order.rejectedPackets + report.rejectedPackets;
  await tx.productionOrder.update({
    where: { id: order.id },
    data: { completedGoodPackets: good, rejectedPackets: rejected, status: progressStatus(good, rejected), version: { increment: 1 } },
  });
  await tx.productionReport.update({ where: { id: reportId }, data: { status: "SUBMITTED", submittedAt: new Date() } });
  await writeAudit(tx, actor, "REPORT_SUBMITTED", "ProductionOrder", order.id, {
    new: { reportNumber: report.reportNumber, good: report.goodPacketsProduced, rejected: report.rejectedPackets },
  });
}

/** Drafts never touched stock, so the employee may remove them. */
export async function discardReport(actor: Actor, reportId: string): Promise<void> {
  const { productionOrderId } = await ownReport(actor, reportId);
  await inTransaction(async (tx) => {
    await lock(tx, "order", productionOrderId);
    await lock(tx, "report", reportId);
    const report = await tx.productionReport.findUniqueOrThrow({ where: { id: reportId } });
    if (report.status !== "DRAFT") throw conflict("REPORT_SUBMITTED", "Only a draft can be deleted.");
    await tx.productionReport.delete({ where: { id: reportId } });
  });
}

/** Approval is what makes the packets available for sale. */
export async function approveReport(actor: Actor, reportId: string, notes: string | null = null) {
  requireOwner(actor);
  const { productionOrder } = await getReport(reportId);
  await inTransaction(async (tx) => {
    await lock(tx, "order", productionOrder.id);
    await lock(tx, "report", reportId);
    const report = await tx.productionReport.findUniqueOrThrow({ where: { id: reportId }, include: { productionOrder: { select: { productId: true } } } });
    if (report.status === "APPROVED") return;
    if (report.status !== "SUBMITTED") throw conflict("INVALID_STATUS_CHANGE", "Only a submitted report can be approved.");
    const released = await releaseReportPackets(tx, actor.userId, { ...report, productId: report.productionOrder.productId });
    await tx.productionReport.update({
      where: { id: reportId },
      data: { status: "APPROVED", reviewedById: actor.userId, reviewedAt: new Date(), reviewNotes: notes },
    });
    await writeAudit(tx, actor, "REPORT_APPROVED", "ProductionOrder", report.productionOrderId, { new: { reportNumber: report.reportNumber, released, notes } });
  });
  return getReport(reportId);
}

/** The correction process: every stock effect of the report is reversed, then a new report can be sent. */
export async function rejectReport(actor: Actor, reportId: string, reasonText: string) {
  requireOwner(actor);
  const { productionOrder } = await getReport(reportId);
  await inTransaction(async (tx) => {
    await lock(tx, "order", productionOrder.id);
    await lock(tx, "report", reportId);
    const report = await tx.productionReport.findUniqueOrThrow({ where: { id: reportId }, include: { productionOrder: true } });
    if (report.status === "REJECTED") return;
    if (report.status === "DRAFT") throw conflict("INVALID_STATUS_CHANGE", "This report has not been submitted.");
    const order = report.productionOrder;
    if (order.status === "COMPLETED") throw conflict("ORDER_COMPLETED", "Reopen the order before rejecting one of its reports.");
    const notes = `Report rejected: ${reasonText}`;
    await reverseMaterialMovements(tx, actor.userId, { productionReportId: reportId }, notes);
    await reverseFinishedGoodsMovements(tx, actor.userId, { productionReportId: reportId }, notes);
    const good = order.completedGoodPackets - report.goodPacketsProduced;
    const rejected = order.rejectedPackets - report.rejectedPackets;
    await tx.productionOrder.update({
      where: { id: order.id },
      data: { completedGoodPackets: good, rejectedPackets: rejected, status: progressStatus(good, rejected), version: { increment: 1 } },
    });
    await tx.productionReport.update({
      where: { id: reportId },
      data: { status: "REJECTED", reviewedById: actor.userId, reviewedAt: new Date(), reviewNotes: reasonText },
    });
    await writeAudit(tx, actor, "REPORT_REJECTED", "ProductionOrder", order.id, {
      old: { status: report.status, good: report.goodPacketsProduced, rejected: report.rejectedPackets },
      new: { reportNumber: report.reportNumber, reason: reasonText },
    });
  });
  return getReport(reportId);
}
