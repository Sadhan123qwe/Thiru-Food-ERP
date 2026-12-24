import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import type { Actor } from "@/lib/auth/actor";
import { hashPassword } from "@/lib/auth/password";
import { today } from "@/lib/dates";
import { db } from "@/lib/db";
import { createEmployee } from "@/modules/employees/service";
import { createIssue } from "@/modules/material-issues/service";
import { activatePlan, createPlan } from "@/modules/production-plans/service";
import { startProduction } from "@/modules/production-orders/service";
import { createProduct } from "@/modules/products/service";
import { approveReport, createReport } from "@/modules/production-reports/service";
import { createPurchase } from "@/modules/purchases/service";
import { createMaterial } from "@/modules/raw-materials/service";
import { createRecipe } from "@/modules/recipes/service";
import { createSupplier } from "@/modules/suppliers/service";
import { createTeam } from "@/modules/teams/service";
import { findDiscrepancies } from "@/services/reconciliation.service";

export const tag = () => randomUUID().slice(0, 8);

/** Hashing is deliberately slow, so each test file does it once. */
let passwordHash: Promise<string> | undefined;

export async function owner(): Promise<Actor> {
  const user = await db.user.create({ data: { name: "Test Owner", username: `owner-${tag()}`, passwordHash: "x", role: "OWNER" } });
  return { userId: user.id, name: user.name, username: user.username, role: "OWNER", employeeId: null };
}

export async function employee(boss: Actor): Promise<Actor & { employeeId: string }> {
  const username = `worker-${tag()}`;
  const created = await createEmployee(boss, {
    fullName: username, employeeCode: null, phone: null, address: null, joiningDate: null, notes: null, login: null,
  });
  passwordHash ??= hashPassword("test-password");
  const user = await db.user.create({
    data: { name: username, username, passwordHash: await passwordHash, role: "EMPLOYEE", employeeId: created.id },
  });
  return { userId: user.id, name: username, username, role: "EMPLOYEE", employeeId: created.id };
}

export async function unit(code: string) {
  return db.measurementUnit.findUniqueOrThrow({ where: { code } });
}

export async function material(boss: Actor, minimumKg = "0") {
  const kg = await unit("kg");
  return createMaterial(boss, {
    category: null, description: null, materialName: `Material ${tag()}`, materialCode: null, dimension: "MASS", minimumStock: minimumKg,
    minimumStockUnitId: kg.id, defaultPurchaseUnitId: kg.id, isActive: true,
  });
}

export async function supplier(boss: Actor) {
  return createSupplier(boss, { supplierName: `Supplier ${tag()}`, contactPerson: null, phone: null, email: null, address: null, notes: null, isActive: true });
}

export async function purchase(boss: Actor, lines: { materialId: string; kg: string; expiryDate?: string }[], post = true, key?: string) {
  const kg = await unit("kg");
  return createPurchase(boss, {
    supplierId: (await supplier(boss)).id, purchaseDate: today(), invoiceNumber: null, notes: null, post, idempotencyKey: key,
    items: lines.map((l) => ({ rawMaterialId: l.materialId, quantity: l.kg, unitId: kg.id, unitPrice: "50", expiryDate: l.expiryDate ?? null, supplierBatchNumber: null })),
  });
}

export async function product(boss: Actor, recipe: { materialId: string; grams: string }[]) {
  const g = await unit("g");
  const created = await createProduct(boss, {
    category: null, description: null, productName: `Product ${tag()}`, productCode: null, packetSize: "500", packetSizeUnitId: g.id, sellingPrice: null, status: "ACTIVE",
  });
  const version = await recipeVersion(boss, created.id, recipe);
  return { ...created, recipeId: version.id };
}

export async function recipeVersion(boss: Actor, productId: string, recipe: { materialId: string; grams: string }[], activate = true) {
  const g = await unit("g");
  return createRecipe(boss, productId, {
    preparationInstructions: "Clean", mixingInstructions: "Mix", packagingInstructions: "Pack", yieldPerPacket: null, yieldUnitId: null, activate,
    ingredients: recipe.map((r) => ({ rawMaterialId: r.materialId, quantityPerPacket: r.grams, unitId: g.id, preparationNotes: null })),
  });
}

export const planLine = (productId: string, targetPackets: number, employeeIds: string[] = [], teamIds: string[] = []) => ({
  productId, targetPackets, priority: "NORMAL" as const, instructions: null, plannedStartAt: null, plannedEndAt: null, employeeIds, teamIds,
});

export async function team(boss: Actor, employeeIds: string[]) {
  return createTeam(boss, { teamName: `Team ${tag()}`, notes: null, isActive: true, employeeIds });
}

export async function plan(boss: Actor, orders: ReturnType<typeof planLine>[]) {
  return createPlan(boss, { productionDate: today(), title: null, notes: null, orders });
}

export async function issue(boss: Actor, orderId: string, lines: { materialId: string; grams: string; batchId?: string }[], notes: string | null = null, key?: string) {
  const g = await unit("g");
  return createIssue(boss, orderId, {
    items: lines.map((l) => ({ rawMaterialId: l.materialId, quantity: l.grams, unitId: g.id, batchId: l.batchId ?? null, notes: null })), notes, post: true, idempotencyKey: key,
  });
}

export const usage = (materialId: string, consumed: string, returned = "0", wasted = "0", wastageReason: string | null = null) => ({
  rawMaterialId: materialId, consumed, returned, wasted, wastageReason, notes: null,
});

export async function report(
  worker: Actor, orderId: string, goodPackets: number, rejectedPackets: number, materials: ReturnType<typeof usage>[], submit = true, key?: string,
  replacesReportId: string | null = null,
) {
  return createReport(worker, orderId, { goodPackets, rejectedPackets, notes: null, materials, submit, replacesReportId, idempotencyKey: key });
}

/** The owner approves everything that waits for this order. */
export async function approveAll(boss: Actor, orderId: string) {
  for (const { id } of await db.productionReport.findMany({ where: { productionOrderId: orderId, status: "SUBMITTED" } })) await approveReport(boss, id);
}

/**
 * A started order: 20 packets of 200 g rice and 50 g dal, fully issued (4 kg + 1 kg)
 * from a store that had 10 kg of each.
 */
export async function startedOrder() {
  const boss = await owner();
  const worker = await employee(boss);
  const rice = await material(boss);
  const dal = await material(boss);
  await purchase(boss, [{ materialId: rice.id, kg: "10" }, { materialId: dal.id, kg: "10" }]);
  const mix = await product(boss, [{ materialId: rice.id, grams: "200" }, { materialId: dal.id, grams: "50" }]);
  const draft = await plan(boss, [planLine(mix.id, 20, [worker.employeeId])]);
  await activatePlan(boss, draft.id);
  const orderId = draft.orders[0]!.id;
  await issue(boss, orderId, [{ materialId: rice.id, grams: "4000" }, { materialId: dal.id, grams: "1000" }]);
  await startProduction(worker, orderId);
  return { boss, worker, rice, dal, mix, planId: draft.id, orderId };
}

export async function store(materialId: string): Promise<number> {
  const row = await db.materialStockBalance.findFirst({ where: { rawMaterialId: materialId, bucketType: "STORE" } });
  return Number(row?.quantityBase ?? 0);
}

export async function held(orderId: string, materialId: string): Promise<number> {
  const row = await db.materialStockBalance.findFirst({ where: { rawMaterialId: materialId, productionOrderId: orderId } });
  return Number(row?.quantityBase ?? 0);
}

/** Approved packets that can be sold. */
export async function finished(productId: string): Promise<number> {
  return (await db.finishedGoodsBalance.findUnique({ where: { productId } }))?.availablePackets ?? 0;
}

/** Reported packets that wait for approval. */
export async function waiting(productId: string): Promise<number> {
  return (await db.finishedGoodsBalance.findUnique({ where: { productId } }))?.heldPackets ?? 0;
}

/** The batches of a material in the order they were received. */
export async function batchesOf(materialId: string) {
  const rows = await db.materialBatch.findMany({ where: { rawMaterialId: materialId }, orderBy: { batchNumber: "asc" }, include: { balances: { where: { bucketType: "STORE" } } } });
  return rows.map((row) => ({ id: row.id, batchNumber: row.batchNumber, expiryDate: row.expiryDate, totalPrice: row.totalPrice, store: Number(row.balances[0]?.quantityBase ?? 0) }));
}

export async function expectBalanced() {
  expect(await findDiscrepancies(db)).toEqual([]);
}

export const code = (value: string) => expect.objectContaining({ code: value });
