import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { addDays, dateString, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { getBatch, listBatches, storeBatches, updateBatch } from "@/modules/material-batches/service";
import { cancelIssue } from "@/modules/material-issues/service";
import { completeOrder, getOrder } from "@/modules/production-orders/service";
import { activatePlan } from "@/modules/production-plans/service";
import { rejectReport } from "@/modules/production-reports/service";
import { cancelPurchase, createPurchase } from "@/modules/purchases/service";
import { adjustMaterialStock, getMaterial, listMaterials, lowStockMaterials } from "@/modules/raw-materials/service";
import {
  approveAll, batchesOf, code, employee, expectBalanced, held, issue, material, owner, plan, planLine, product, purchase, report, startedOrder, store, supplier, unit, usage,
} from "./fixtures";

const day = (days: number) => addDays(today(), days);
const nextBatch = { expiryDate: null, supplierBatchNumber: null };

/** An active order for 20 packets of 200 g rice, bought in two deliveries: 3 kg that expires later, then 5 kg that expires sooner. */
async function twoBatches() {
  const boss = await owner();
  const worker = await employee(boss);
  const rice = await material(boss);
  await purchase(boss, [{ materialId: rice.id, kg: "3", expiryDate: day(90) }]);
  await purchase(boss, [{ materialId: rice.id, kg: "5", expiryDate: day(40) }]);
  const mix = await product(boss, [{ materialId: rice.id, grams: "200" }]);
  const { id, orders } = await plan(boss, [planLine(mix.id, 20, [worker.employeeId]), planLine(mix.id, 20, [worker.employeeId])]);
  await activatePlan(boss, id, "Test");
  return { boss, worker, rice, mix, orderId: orders[0]!.id, otherId: orders[1]!.id };
}
const inStore = async (materialId: string) => (await batchesOf(materialId)).map((b) => b.store);

describe("purchase batches", () => {
  it("keeps quantity, price and expiry date of each delivery apart", async () => {
    const boss = await owner();
    const [rice, kg, seller] = [await material(boss), await unit("kg"), await supplier(boss)];
    const buy = (quantity: string, unitPrice: string | null, expiryDate: string | null, supplierBatchNumber: string | null) =>
      createPurchase(boss, { supplierId: seller.id, purchaseDate: today(), invoiceNumber: null, notes: null, post: true, items: [{ rawMaterialId: rice.id, quantity, unitId: kg.id, unitPrice, expiryDate, supplierBatchNumber }] });
    const first = await buy("10", "50", day(60), "L-778");
    await buy("5", "62.5", day(120), null);
    await buy("1", null, null, null);
    const { rows } = await listBatches(boss, { materialId: rice.id });
    expect(rows.map((b) => [Number(b.inStore), b.totalPrice?.toString() ?? null, b.expiryDate && dateString(b.expiryDate), b.supplierBatchNumber]).reverse()).toEqual([
      [10_000, "500", day(60), "L-778"], [5_000, "312.5", day(120), null], [1_000, null, null, null],
    ]);
    expect(new Set(rows.map((b) => b.batchNumber)).size).toBe(3);
    expect(first.items[0]!.batch?.batchNumber).toMatch(/^BAT-\d{4}-\d{4,}$/);
    expect(await store(rice.id)).toBe(16_000);
    await expect(buy("1", null, day(-1), null)).rejects.toEqual(code("INVALID_EXPIRY"));
    await expectBalanced();
  });

  it("uses the batch that expires first, then the next one", async () => {
    const { boss, rice, orderId } = await twoBatches();
    await issue(boss, orderId, [{ materialId: rice.id, grams: "4000" }]);
    expect(await inStore(rice.id)).toEqual([3000, 1000]);
    await issue(boss, orderId, [{ materialId: rice.id, grams: "1500" }], "Extra");
    expect(await inStore(rice.id)).toEqual([2500, 0]);
    const order = await getOrder(boss, orderId);
    expect(order.batches.map((b) => Number(b.issued))).toEqual([5000, 500]);
    expect(await held(orderId, rice.id)).toBe(5500);
    await expectBalanced();
  });

  it("uses the batch the owner chooses, and no other", async () => {
    const { boss, rice, orderId } = await twoBatches();
    const [later] = await batchesOf(rice.id);
    await expect(issue(boss, orderId, [{ materialId: rice.id, grams: "4000", batchId: later!.id }])).rejects.toEqual(code("INSUFFICIENT_STOCK"));
    const sent = await issue(boss, orderId, [{ materialId: rice.id, grams: "2000", batchId: later!.id }]);
    expect(await inStore(rice.id)).toEqual([1000, 5000]);
    const [foreign] = await batchesOf((await twoBatches()).rice.id);
    await expect(issue(boss, orderId, [{ materialId: rice.id, grams: "100", batchId: foreign!.id }])).rejects.toEqual(code("UNKNOWN_BATCH"));
    await cancelIssue(boss, sent.id, "Wrong bag");
    expect(await inStore(rice.id)).toEqual([3000, 5000]);
    await expectBalanced();
  });

  it("follows a batch to the finished products and back", async () => {
    const { boss, worker, rice, orderId } = await twoBatches();
    const [later, sooner] = await batchesOf(rice.id);
    await issue(boss, orderId, [{ materialId: rice.id, grams: "5500" }], "Extra");
    await db.productionOrder.update({ where: { id: orderId }, data: { status: "IN_PROGRESS" } });
    // 4000 g used from the batch that expires first, 100 g wasted, 900 g + 500 g come back.
    await report(worker, orderId, 20, 0, [usage(rice.id, "4000", "1400", "100", "Spilled")]);
    await approveAll(boss, orderId);
    await completeOrder(boss, orderId, { shortfallReason: null, leftovers: [] });

    const order = await getOrder(boss, orderId);
    const figures = order.batches.map((b) => [b.batchId, ...[b.issued, b.consumed, b.returned, b.wasted, b.held].map(Number)]);
    expect(figures).toEqual([[sooner!.id, 5000, 4000, 900, 100, 0], [later!.id, 500, 0, 500, 0, 0]]);
    const batch = await getBatch(boss, sooner!.id);
    expect(batch.usedIn.map((u) => [u.order.id, u.order.completedGoodPackets, Number(u.used), Number(u.wasted)])).toEqual([[orderId, 20, 4000, 100]]);
    expect(Number(batch.inStore)).toBe(900);
    await expectBalanced();
  });

  it("gives material back to the batches it came from when a report is rejected", async () => {
    const { boss, worker, rice, orderId } = await twoBatches();
    await issue(boss, orderId, [{ materialId: rice.id, grams: "5500" }], "Extra");
    await db.productionOrder.update({ where: { id: orderId }, data: { status: "IN_PROGRESS" } });
    const before = (await getOrder(boss, orderId)).batches.map((b) => Number(b.held));
    const sent = await report(worker, orderId, 20, 0, [usage(rice.id, "5200", "300")]);
    await rejectReport(boss, sent.id, "Wrong");
    expect((await getOrder(boss, orderId)).batches.map((b) => Number(b.held))).toEqual(before);
    await expectBalanced();
  });

  it("does not over-issue a batch when two orders ask at the same moment", async () => {
    const { boss, rice, orderId, otherId } = await twoBatches();
    const [, sooner] = await batchesOf(rice.id);
    const results = await Promise.allSettled([orderId, otherId].map((id) => issue(boss, id, [{ materialId: rice.id, grams: "3000", batchId: sooner!.id }])));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await inStore(rice.id)).toEqual([3000, 2000]);
    // Automatic choice at the same moment: together they take exactly what is there.
    await Promise.all([orderId, otherId].map((id) => issue(boss, id, [{ materialId: rice.id, grams: "1000" }], "Extra")));
    expect(await inStore(rice.id)).toEqual([3000, 0]);
    await expectBalanced();
  });

  it("cancels a purchase only while its own batch is complete", async () => {
    const boss = await owner();
    const [rice, kg] = [await material(boss), await unit("kg")];
    const first = await purchase(boss, [{ materialId: rice.id, kg: "5" }]);
    const second = await purchase(boss, [{ materialId: rice.id, kg: "5" }]);
    const out = { direction: "OUT" as const, quantity: "1", unitId: kg.id, reason: "DAMAGED" as const, expiryDate: null, notes: null };
    await adjustMaterialStock(boss, rice.id, { ...out, batchId: (await batchesOf(rice.id))[1]!.id });
    // 9 kg are in the store, but one of the two deliveries is no longer complete.
    await expect(cancelPurchase(boss, second.id, "Mistake")).rejects.toEqual(code("INSUFFICIENT_STOCK"));
    await cancelPurchase(boss, first.id, "Mistake");
    expect(await inStore(rice.id)).toEqual([0, 4000]);
    await expectBalanced();
  });
});

describe("expiry dates", () => {
  async function expired() {
    const s = await twoBatches();
    const [good, old] = await batchesOf(s.rice.id);
    const change = (batchId: string, expiryDate: string) => db.materialBatch.update({ where: { id: batchId }, data: { expiryDate: new Date(expiryDate) } });
    await change(old!.id, day(-1));
    return { ...s, good: good!, old: old!, change };
  }

  it("never issues expired material, neither automatically nor on request", async () => {
    const { boss, rice, orderId, old, change } = await expired();
    await expect(issue(boss, orderId, [{ materialId: rice.id, grams: "4000" }])).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK", message: expect.stringContaining("expired") });
    await expect(issue(boss, orderId, [{ materialId: rice.id, grams: "100", batchId: old.id }])).rejects.toEqual(code("BATCH_EXPIRED"));
    await issue(boss, orderId, [{ materialId: rice.id, grams: "3000" }]);
    expect(await inStore(rice.id)).toEqual([0, 5000]);
    // The last day still counts.
    await change(old.id, today());
    await issue(boss, orderId, [{ materialId: rice.id, grams: "1000" }]);
    expect(await inStore(rice.id)).toEqual([0, 4000]);
    await expectBalanced();
  });

  it("plans and warns with what can still be used", async () => {
    const { boss, rice, mix } = await expired();
    const draft = await plan(boss, [planLine(mix.id, 20)]);
    expect(Number(draft.requirements[0]!.available)).toBe(3000);
    await expect(activatePlan(boss, draft.id)).rejects.toEqual(code("STOCK_SHORTAGE"));
    const kg = await unit("kg");
    await db.rawMaterial.update({ where: { id: rice.id }, data: { minimumStockBase: "4000" } });
    const { rows } = await listMaterials(boss, { q: rice.materialName });
    expect([Number(rows[0]!.stock), Number(rows[0]!.expired), rows[0]!.level]).toEqual([8000, 5000, "LOW"]);
    expect((await lowStockMaterials(boss)).map((m) => m.id)).toContain(rice.id);
    expect(await getMaterial(boss, rice.id)).toMatchObject({ level: "LOW" });
    // Throwing it away takes the expired batch without being told.
    await adjustMaterialStock(boss, rice.id, { direction: "OUT", quantity: "5", unitId: kg.id, reason: "EXPIRED", batchId: null, expiryDate: null, notes: null });
    expect(await inStore(rice.id)).toEqual([3000, 0]);
    await expectBalanced();
  });

  it("finds batches by state and lets the owner correct the date", async () => {
    const { boss, rice, good, old } = await expired();
    const ids = async (view: "IN_STOCK" | "SOON" | "EXPIRED" | "USED_UP") => (await listBatches(boss, { materialId: rice.id, view })).rows.map((b) => b.id);
    expect([await ids("IN_STOCK"), await ids("SOON"), await ids("EXPIRED"), await ids("USED_UP")]).toEqual([[old.id, good.id], [], [old.id], []]);
    expect((await storeBatches(boss, [rice.id])).map((b) => [b.id, b.expired])).toEqual([[old.id, true], [good.id, false]]);
    await updateBatch(boss, old.id, { expiryDate: day(10), supplierBatchNumber: "X1", totalPrice: "1", notes: "Read the label again" });
    expect([await ids("SOON"), await ids("EXPIRED")]).toEqual([[old.id], []]);
    // The price of a purchase cannot be changed here.
    expect((await getBatch(boss, old.id)).totalPrice?.toString()).toBe("250");
    expect(await db.auditLog.count({ where: { action: "BATCH_UPDATED", entityId: old.id } })).toBe(1);
  });
});

describe("stock without a purchase", () => {
  it("puts opening stock into its own batch, or adds to one that is chosen", async () => {
    const boss = await owner();
    const [rice, kg] = [await material(boss), await unit("kg")];
    const add = { direction: "IN" as const, quantity: "3", unitId: kg.id, reason: "OPENING_STOCK" as const, batchId: null, expiryDate: day(20), notes: null, idempotencyKey: randomUUID() };
    await Promise.all([adjustMaterialStock(boss, rice.id, add), adjustMaterialStock(boss, rice.id, add)]);
    const [batch, ...rest] = await batchesOf(rice.id);
    expect([rest.length, batch!.store, dateString(batch!.expiryDate!)]).toEqual([0, 3000, day(20)]);
    await adjustMaterialStock(boss, rice.id, { ...add, reason: "STOCK_COUNT", quantity: "0.5", batchId: batch!.id, idempotencyKey: randomUUID() });
    expect(await inStore(rice.id)).toEqual([3500]);
    await updateBatch(boss, batch!.id, { ...nextBatch, totalPrice: "120.50", notes: null });
    expect((await getBatch(boss, batch!.id)).totalPrice?.toString()).toBe("120.5");
    const other = await material(boss);
    await expect(adjustMaterialStock(boss, other.id, { ...add, batchId: batch!.id, idempotencyKey: randomUUID() })).rejects.toEqual(code("UNKNOWN_BATCH"));
    await expectBalanced();
  });

  it("shows batch and expiry date on the employee's sheet, but no price", async () => {
    const { worker, orderId } = await startedOrder();
    const { myOrder } = await import("@/modules/employee-workspace/service");
    const sheet = await myOrder(worker, orderId);
    expect(sheet.materials.every((m) => m.batches.length === 1 && /^BAT-/.test(m.batches[0]!.batchNumber))).toBe(true);
    expect(JSON.stringify(sheet)).not.toMatch(/price|amount|supplier/i);
  });
});
