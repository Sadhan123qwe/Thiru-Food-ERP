import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getPlan } from "@/modules/production-plans/service";
import { authoriseOverproduction, completeOrder, getOrder, reopenOrder, settleHeldMaterial } from "@/modules/production-orders/service";
import { approveReport, rejectReport, submitReport } from "@/modules/production-reports/service";
import { cancelHandover, confirmHandover, createHandover } from "@/modules/sales-handover/service";
import { approveAll, code, expectBalanced, finished, held, report, startedOrder, store, usage, waiting } from "./fixtures";

const status = async (id: string) => (await db.productionOrder.findUniqueOrThrow({ where: { id } })).status;

describe("production reports", () => {
  it("posts consumption, returns, wastage and good packets together", async () => {
    const { worker, orderId, rice, dal, mix, boss } = await startedOrder();
    await report(worker, orderId, 15, 1, [usage(rice.id, "3200", "500", "100", "Spilled"), usage(dal.id, "800")]);
    expect(await store(rice.id)).toBe(6500);
    expect(await held(orderId, rice.id)).toBe(200);
    expect(await held(orderId, dal.id)).toBe(200);
    expect(await waiting(mix.id)).toBe(15); // Rejected packets never enter stock.
    expect(await finished(mix.id)).toBe(0); // Nothing is for sale before the owner approves.
    const order = await getOrder(boss, orderId);
    expect(order).toMatchObject({ status: "PARTIALLY_COMPLETED", completedGoodPackets: 15, rejectedPackets: 1, remaining: 4 });
    const row = order.materials.find((m) => m.rawMaterialId === rice.id)!;
    expect([row.issued, row.consumed, row.returned, row.wasted, row.held].map(Number)).toEqual([4000, 3200, 500, 100, 200]);
    expect(order.materials.every((m) => m.reconciled)).toBe(true);
    await expectBalanced();
  });

  it("ignores drafts and never counts a submission twice", async () => {
    const { worker, orderId, rice, mix } = await startedOrder();
    const draft = await report(worker, orderId, 5, 0, [usage(rice.id, "1000")], false);
    expect(await waiting(mix.id)).toBe(0);
    expect(await held(orderId, rice.id)).toBe(4000);
    await Promise.all([1, 2, 3, 4].map(() => submitReport(worker, draft.id)));
    expect(await waiting(mix.id)).toBe(5);
    expect(await held(orderId, rice.id)).toBe(3000);
    const key = randomUUID();
    await Promise.all([1, 2, 3].map(() => report(worker, orderId, 2, 0, [usage(rice.id, "400")], true, key)));
    expect(await waiting(mix.id)).toBe(7);
    await expectBalanced();
  });

  it("rejects impossible quantities without leaving a trace", async () => {
    const { boss, worker, orderId, rice, dal, mix } = await startedOrder();
    await expect(report(worker, orderId, 21, 0, [])).rejects.toEqual(code("EXCEEDS_TARGET"));
    await expect(report(worker, orderId, 0, 0, [])).rejects.toEqual(code("EMPTY_REPORT"));
    // Rice is fine, dal is not: nothing at all may be saved.
    await expect(report(worker, orderId, 10, 0, [usage(rice.id, "2000"), usage(dal.id, "1000.0001")])).rejects.toEqual(code("EXCEEDS_ISSUED_MATERIAL"));
    await expect(report(worker, orderId, 1, 0, [usage(rice.id, "0", "0", "5")])).rejects.toEqual(code("WASTAGE_REASON_REQUIRED"));
    expect(await held(orderId, rice.id)).toBe(4000);
    expect(await waiting(mix.id)).toBe(0);
    expect(await db.productionReport.count({ where: { productionOrderId: orderId } })).toBe(0);
    await authoriseOverproduction(boss, orderId, { extraPackets: 2, reason: "Bags ran full" });
    await report(worker, orderId, 22, 0, []);
    expect(await waiting(mix.id)).toBe(22);
  });

  it("keeps totals right when two employees report at the same moment", async () => {
    const { worker, orderId, rice, mix } = await startedOrder();
    const results = await Promise.allSettled([12, 12].map((n) => report(worker, orderId, n, 0, [usage(rice.id, String(n * 200))])));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await waiting(mix.id)).toBe(12);
    await expectBalanced();
  });

  it("reverses every effect when the owner rejects a report", async () => {
    const { boss, worker, orderId, rice, mix } = await startedOrder();
    const sent = await report(worker, orderId, 10, 1, [usage(rice.id, "2200", "300", "100", "Burnt")]);
    await approveReport(boss, sent.id);
    expect(await finished(mix.id)).toBe(10);
    await Promise.all([rejectReport(boss, sent.id, "Counted twice"), rejectReport(boss, sent.id, "Counted twice")]);
    expect([await finished(mix.id), await waiting(mix.id)]).toEqual([0, 0]);
    expect(await store(rice.id)).toBe(6000);
    expect(await held(orderId, rice.id)).toBe(4000);
    expect(await getOrder(boss, orderId)).toMatchObject({ status: "IN_PROGRESS", completedGoodPackets: 0, rejectedPackets: 0 });
    await expect(submitReport(worker, sent.id)).rejects.toEqual(code("REPORT_REJECTED"));
    await report(worker, orderId, 9, 1, [usage(rice.id, "2000")]);
    expect(await waiting(mix.id)).toBe(9);
    await expectBalanced();
  });

  it("does not reverse a report whose packets were already handed over", async () => {
    const { boss, worker, orderId, mix } = await startedOrder();
    const sent = await report(worker, orderId, 10, 0, []);
    await approveReport(boss, sent.id);
    await createHandover(boss, { handoverDate: "2026-01-15", receivedBy: "Sales", notes: null, confirm: true, items: [{ productId: mix.id, quantityPackets: 5, notes: null }] });
    await expect(rejectReport(boss, sent.id, "Mistake")).rejects.toEqual(code("INSUFFICIENT_FINISHED_STOCK"));
    expect(await finished(mix.id)).toBe(5);
    await expectBalanced();
  });
});

describe("approval", () => {
  const handover = (productId: string, quantityPackets: number) => ({ handoverDate: "2026-01-15", receivedBy: "Sales", notes: null, confirm: true, items: [{ productId, quantityPackets, notes: null }] });

  it("keeps reported packets away from sales until the owner approves, and releases them once", async () => {
    const { boss, worker, orderId, mix } = await startedOrder();
    const sent = await report(worker, orderId, 10, 0, []);
    expect([await waiting(mix.id), await finished(mix.id)]).toEqual([10, 0]);
    await expect(createHandover(boss, handover(mix.id, 1))).rejects.toEqual(code("INSUFFICIENT_FINISHED_STOCK"));
    await Promise.all([1, 2, 3].map(() => approveReport(boss, sent.id)));
    expect([await waiting(mix.id), await finished(mix.id)]).toEqual([0, 10]);
    await createHandover(boss, handover(mix.id, 4));
    expect(await finished(mix.id)).toBe(6);
    await expectBalanced();
  });

  it("lets a wrong count be corrected before it can be sold", async () => {
    const { boss, worker, orderId, rice, mix } = await startedOrder();
    // 20 packets by mistake; it should have been 2.
    const wrong = await report(worker, orderId, 20, 0, [usage(rice.id, "4000")]);
    await rejectReport(boss, wrong.id, "Only 2 were made");
    expect([await waiting(mix.id), await finished(mix.id), await held(orderId, rice.id)]).toEqual([0, 0, 4000]);
    const right = await report(worker, orderId, 2, 0, [usage(rice.id, "400")], true, undefined, wrong.id);
    expect(right.replacesReport?.reportNumber).toBe(wrong.reportNumber);
    await approveReport(boss, right.id);
    expect([await waiting(mix.id), await finished(mix.id), await held(orderId, rice.id)]).toEqual([0, 2, 3600]);
    const order = await getOrder(boss, orderId);
    expect(order.reports.find((r) => r.id === wrong.id)).toMatchObject({ status: "REJECTED", replacedBy: { reportNumber: right.reportNumber } });
    await expectBalanced();
  });

  it("corrects only an own, rejected report of the same order, and only once", async () => {
    const { boss, worker, orderId } = await startedOrder();
    const other = await startedOrder();
    const sent = await report(worker, orderId, 3, 0, []);
    const correct = (by: typeof worker, order: string) => report(by, order, 1, 0, [], true, undefined, sent.id);
    await expect(correct(worker, orderId)).rejects.toEqual(code("NOT_REJECTED"));
    await rejectReport(boss, sent.id, "Wrong");
    await expect(correct(other.worker, other.orderId)).rejects.toEqual(code("NOT_FOUND"));
    const results = await Promise.allSettled([correct(worker, orderId), correct(worker, orderId)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(correct(worker, orderId)).rejects.toEqual(code("ALREADY_CORRECTED"));
  });

  it("must be decided before the order can be completed", async () => {
    const { boss, worker, orderId, mix } = await startedOrder();
    await report(worker, orderId, 20, 0, []);
    const complete = () => completeOrder(boss, orderId, { shortfallReason: null, leftovers: [], heldMaterial: "RETURN" });
    await expect(complete()).rejects.toEqual(code("REPORTS_TO_REVIEW"));
    expect(await status(orderId)).toBe("PARTIALLY_COMPLETED");
    await approveAll(boss, orderId);
    await complete();
    expect([await status(orderId), await finished(mix.id)]).toEqual(["COMPLETED", 20]);
    await expectBalanced();
  });
});

describe("completing orders", () => {
  it("asks for a shortfall reason and for what happened to held material", async () => {
    const { boss, worker, orderId, rice, dal, planId } = await startedOrder();
    await report(worker, orderId, 15, 1, [usage(rice.id, "3200"), usage(dal.id, "800")]);
    await approveAll(boss, orderId);
    await expect(completeOrder(boss, orderId, { shortfallReason: null, leftovers: [] })).rejects.toEqual(code("SHORTFALL_REASON_REQUIRED"));
    await expect(completeOrder(boss, orderId, { shortfallReason: "Mixer stopped", leftovers: [] })).rejects.toEqual(code("HELD_MATERIAL"));
    await completeOrder(boss, orderId, { shortfallReason: "Mixer stopped", leftovers: [], heldMaterial: "RETURN" });
    expect(await store(rice.id)).toBe(6800);
    expect(await held(orderId, rice.id)).toBe(0);
    expect((await getPlan(boss, planId)).status).toBe("COMPLETED");
    await expect(report(worker, orderId, 1, 0, [])).rejects.toEqual(code("ORDER_COMPLETED"));

    await reopenOrder(boss, orderId, "More packets found");
    expect(await status(orderId)).toBe("PARTIALLY_COMPLETED");
    expect((await getPlan(boss, planId)).status).toBe("ACTIVE");
    await report(worker, orderId, 4, 0, []);
    // Good packets (19) are still below the target of 20 because one was rejected.
    await approveAll(boss, orderId);
    await completeOrder(boss, orderId, { shortfallReason: "One rejected", leftovers: [] });
    await expectBalanced();
  });

  it("completes only when allocated = used + returned + wasted for every material", async () => {
    const { boss, worker, orderId, rice, dal } = await startedOrder();
    await report(worker, orderId, 20, 0, [usage(rice.id, "3000"), usage(dal.id, "900")]);
    await approveAll(boss, orderId);
    const line = (rawMaterialId: string, consumed: string, returned: string, wasted: string, wastageReason: string | null = null) => ({ rawMaterialId, consumed, returned, wasted, wastageReason });
    const complete = (leftovers: ReturnType<typeof line>[]) => completeOrder(boss, orderId, { shortfallReason: null, leftovers });

    await expect(complete([line(rice.id, "700", "200", "50", "Spilled"), line(dal.id, "100", "0", "0")])).rejects.toMatchObject({ code: "HELD_MATERIAL", message: expect.stringContaining(`50 g ${rice.materialName}`) });
    await expect(complete([line(rice.id, "900", "200", "0"), line(dal.id, "100", "0", "0")])).rejects.toEqual(code("EXCEEDS_ISSUED_MATERIAL"));
    await expect(complete([line(rice.id, "700", "200", "100"), line(dal.id, "100", "0", "0")])).rejects.toEqual(code("WASTAGE_REASON_REQUIRED"));
    expect(await held(orderId, rice.id)).toBe(1000); // The refused attempts left nothing behind.

    await complete([line(rice.id, "700", "200", "100", "Spilled"), line(dal.id, "100", "0", "0")]);
    const order = await getOrder(boss, orderId);
    expect(order.status).toBe("COMPLETED");
    const row = order.materials.find((m) => m.rawMaterialId === rice.id)!;
    expect([row.issued, row.consumed, row.returned, row.wasted, row.held].map(Number)).toEqual([4000, 3700, 200, 100, 0]);
    expect(await store(rice.id)).toBe(6200);
    await expectBalanced();
  });

  it("lets the owner settle held material before completion", async () => {
    const { boss, worker, orderId, rice, dal } = await startedOrder();
    await report(worker, orderId, 20, 0, [usage(rice.id, "3900"), usage(dal.id, "1000")]);
    expect(await held(orderId, rice.id)).toBe(100);
    expect(await store(rice.id)).toBe(6000);
    const line = { rawMaterialId: rice.id, consumed: "0", returned: "60", wasted: "40" };
    await expect(settleHeldMaterial(boss, orderId, { items: [{ ...line, wasted: "41" }], reason: "Weighed" })).rejects.toEqual(code("EXCEEDS_ISSUED_MATERIAL"));
    const key = randomUUID();
    await settleHeldMaterial(boss, orderId, { items: [line], reason: "Weighed", idempotencyKey: key });
    await settleHeldMaterial(boss, orderId, { items: [line], reason: "Weighed", idempotencyKey: key });
    expect(await held(orderId, rice.id)).toBe(0);
    expect(await store(rice.id)).toBe(6060);
    await expectBalanced();
  });
});

describe("sales handover", () => {
  it("reduces stock once, never below zero, and restores it on cancellation", async () => {
    const { boss, worker, orderId, mix } = await startedOrder();
    await report(worker, orderId, 20, 0, []);
    await approveAll(boss, orderId);
    const base = { handoverDate: "2026-01-15", receivedBy: "Sales team", notes: null };
    const draft = await createHandover(boss, { ...base, confirm: false, items: [{ productId: mix.id, quantityPackets: 12, notes: null }] });
    expect(await finished(mix.id)).toBe(20);
    await Promise.all([1, 2, 3].map(() => confirmHandover(boss, draft.id)));
    expect(await finished(mix.id)).toBe(8);
    await expect(createHandover(boss, { ...base, confirm: true, items: [{ productId: mix.id, quantityPackets: 9, notes: null }] })).rejects.toEqual(code("INSUFFICIENT_FINISHED_STOCK"));
    expect(await finished(mix.id)).toBe(8);
    await Promise.all([cancelHandover(boss, draft.id, "Returned"), cancelHandover(boss, draft.id, "Returned")]);
    expect(await finished(mix.id)).toBe(20);
    await expectBalanced();
  });
});
