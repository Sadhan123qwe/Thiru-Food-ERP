import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays, today } from "@/lib/dates";
import { db } from "@/lib/db";
import { ownerDashboard } from "@/modules/dashboard/service";
import { completeOrder } from "@/modules/production-orders/service";
import { rejectReport } from "@/modules/production-reports/service";
import { REPORTS, type ReportSlug } from "@/modules/reports/definitions";
import { safeText, toCsv, toXlsx } from "@/modules/reports/export";
import { runReport } from "@/modules/reports/service";
import { createHandover } from "@/modules/sales-handover/service";
import { approveAll, expectBalanced, report, startedOrder, usage } from "./fixtures";

const period = { from: today(), to: today() };
let s: Awaited<ReturnType<typeof startedOrder>>;
const run = (slug: ReportSlug, filters = {}) => runReport(s.boss, slug, { ...period, ...filters });

beforeAll(async () => {
  s = await startedOrder();
  // A rejected report must not show up in any figure.
  const wrong = await report(s.worker, s.orderId, 9, 0, [usage(s.rice.id, "1800", "0", "50", "Mistake")]);
  await rejectReport(s.boss, wrong.id, "Wrong count");
  await report(s.worker, s.orderId, 15, 2, [usage(s.rice.id, "3400", "500", "100", "=Spilled, on floor"), usage(s.dal.id, "900")]);
  await approveAll(s.boss, s.orderId);
  await completeOrder(s.boss, s.orderId, { shortfallReason: "Machine stopped", leftovers: [], heldMaterial: "RETURN" });
  await createHandover(s.boss, {
    handoverDate: today(), receivedBy: "Shop", notes: null, confirm: true, items: [{ productId: s.mix.id, quantityPackets: 6, notes: null }],
  });
});

it("stores the real time, whatever zone the database server is set to", async () => {
  const [row] = await db.$queryRaw<{ seconds: number }[]>`SELECT abs(extract(epoch FROM now() - max(created_at)))::int AS seconds FROM audit_logs`;
  expect(row!.seconds).toBeLessThan(300);
});

describe("reports", () => {
  it("runs every report with all filters set", async () => {
    for (const slug of Object.keys(REPORTS) as ReportSlug[]) {
      const status = (REPORTS[slug] as { statuses?: readonly string[] }).statuses?.[0];
      const result = await run(slug, { productId: s.mix.id, employeeId: s.worker.employeeId, materialId: s.rice.id, status });
      expect(result.columns.length, slug).toBeGreaterThan(3);
    }
  });

  it("shows production without rejected reports", async () => {
    expect((await run("production")).rows).toEqual([
      { date: today(), product: s.mix.productName, orders: 1, target: 20, good: 15, rejected: 2, remaining: 0 },
    ]);
    expect((await run("employee-production")).rows[0]).toMatchObject({ employee: s.worker.name, reports: 1, good: 15, rejected: 2, rejectRate: "11.8" });
    expect((await run("product-production")).totals).toMatchObject({ good: "15", rejected: "2" });
    expect((await run("production-orders", { status: "COMPLETED" })).rows[0]).toMatchObject({ employees: s.worker.name, shortfall: "Machine stopped" });
    expect((await run("production-orders", { status: "PLANNED" })).total).toBe(0);
  });

  it("compares consumption with the recipe", async () => {
    const { rows } = await run("consumption");
    const of = (name: string) => rows.find((r) => r.material === name)!;
    expect([of(s.rice.materialName).consumed, of(s.rice.materialName).expected, of(s.rice.materialName).difference].map(Number)).toEqual([3400, 3400, 0]);
    expect([of(s.dal.materialName).consumed, of(s.dal.materialName).expected, of(s.dal.materialName).difference].map(Number)).toEqual([900, 850, 50]);
  });

  it("lists wastage, returns, stock and purchases", async () => {
    const wastage = await run("wastage");
    expect(wastage.rows).toHaveLength(1);
    expect(wastage.rows[0]).toMatchObject({ material: s.rice.materialName, unit: "g", person: s.worker.name, reason: "=Spilled, on floor" });
    // 500 g returned in the report and 100 g of dal returned at completion.
    expect((await run("returns")).rows.map((r) => Number(r.quantity)).sort()).toEqual([100, 500]);
    const stock = (await run("inventory", { materialId: s.rice.id })).rows[0]!;
    expect([Number(stock.stock), Number(stock.inProduction)]).toEqual([6500, 0]);
    expect((await run("purchases")).totals).toEqual({ amount: "1000.00" });
  });

  it("carries finished stock from opening to closing", async () => {
    expect((await run("finished-goods")).rows).toEqual([
      { product: s.mix.productName, opening: 0, approved: 15, adjustedIn: 0, handedOver: 6, adjustedOut: 0, closing: 9, waiting: 0 },
    ]);
    const tomorrow = addDays(today(), 1);
    expect((await run("finished-goods", { from: tomorrow, to: tomorrow })).rows[0]).toMatchObject({ opening: 9, approved: 0, handedOver: 0, closing: 9, waiting: 0 });
    expect((await run("sales-handovers")).totals).toEqual({ packets: "6" });
  });

  it("shows that every gram of an order is accounted for", async () => {
    const { rows } = await run("reconciliation");
    const figures = (name: string) => {
      const row = rows.find((r) => r.material === name)!;
      return [row.allocated, row.used, row.returned, row.wasted, row.remaining, row.difference].map(Number).concat(row.status as never);
    };
    expect(rows).toHaveLength(2);
    expect(figures(s.rice.materialName)).toEqual([4000, 3400, 500, 100, 0, 0, "ACCOUNTED"]);
    expect(figures(s.dal.materialName)).toEqual([1000, 900, 100, 0, 0, 0, "ACCOUNTED"]);
    expect((await run("reconciliation", { status: "IN_PRODUCTION" })).total).toBe(0);
    expect((await run("reconciliation", { status: "MISMATCH" })).total).toBe(0);
  });

  it("follows a material batch into the finished product", async () => {
    const batches = await run("batches", { materialId: s.rice.id });
    expect(batches.rows).toHaveLength(1);
    expect(batches.rows[0]).toMatchObject({ material: s.rice.materialName, received: today(), expiry: null, unit: "g", status: "NO_DATE" });
    expect([batches.rows[0]!.quantity, batches.rows[0]!.inStore, batches.rows[0]!.inProduction].map(Number)).toEqual([10000, 6500, 0]);
    const trace = await run("batch-trace", { materialId: s.rice.id });
    expect(trace.rows).toHaveLength(1);
    expect(trace.rows[0]).toMatchObject({ product: s.mix.productName, good: 15, batch: batches.rows[0]!.batch, supplier: batches.rows[0]!.supplier });
    expect([trace.rows[0]!.used, trace.rows[0]!.wasted].map(Number)).toEqual([3400, 100]);
  });

  it("applies the date filter", async () => {
    const past = { from: "2020-01-01", to: "2020-01-31" };
    for (const slug of ["production", "consumption", "wastage", "returns", "purchases", "sales-handovers", "employee-production", "reconciliation", "batch-trace"] as const) {
      expect((await run(slug, past)).total, slug).toBe(0);
    }
  });

  it("is only for the owner, and unknown reports do not exist", async () => {
    await expect(runReport(s.worker, "production", {})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(runReport(s.boss, "constructor", {})).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("export", () => {
  it("writes CSV that spreadsheets cannot run as a formula", async () => {
    const csv = toCsv(await run("wastage"));
    expect(csv.startsWith("\uFEFFDate,Order,Product,Material,Quantity,Unit,Recorded by,Reason\r\n")).toBe(true);
    expect(csv).toContain(`"'=Spilled, on floor"`);
    expect(["+1", "-1", "@a", "ok"].map(safeText)).toEqual(["'+1", "'-1", "'@a", "ok"]);
  });

  it("writes an Excel file with real numbers and dates", async () => {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await toXlsx(await run("wastage")));
    const sheet = workbook.worksheets[0]!;
    expect(sheet.getRow(1).getCell(5).value).toBe("Quantity");
    expect(sheet.getRow(2).getCell(5).value).toBe(100);
    expect(sheet.getRow(2).getCell(1).value).toBeInstanceOf(Date);
    expect(sheet.getRow(2).getCell(8).formula).toBeUndefined();
  });
});

describe("dashboard", () => {
  it("shows the real figures of the day", async () => {
    // A product without packets, first by name, must not push real stock off the list.
    const { packetSizeUnitId, packetSize } = await db.product.findUniqueOrThrow({ where: { id: s.mix.id } });
    await db.product.create({ data: { productCode: "EMPTY", productName: "Aaa empty", packetSize, packetSizeUnitId, finishedGoodsBalance: { create: {} } } });
    const data = await ownerDashboard(s.boss);
    expect(data.finished).toEqual([{ productId: s.mix.id, productName: s.mix.productName, available: 9 }]);
    expect(data.cards).toEqual({ materials: 2, lowStock: 0, orders: 1, inProgress: 0, completed: 1, pendingPackets: 0, finishedPackets: 9, waitingPackets: 0, handedOver: 6 });
    expect(data.employees).toEqual([{ id: s.worker.employeeId, name: s.worker.name, orders: 1, completed: 1, target: 20, good: 15 }]);
    expect(data.purchases).toHaveLength(1);
    expect(data.awaitingReview).toHaveLength(0);
    expect(data.batches).toEqual([]);
    expect((await ownerDashboard(s.boss, addDays(today(), -1))).cards).toMatchObject({ orders: 0, handedOver: 0 });
    await expect(ownerDashboard(s.worker)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expectBalanced();
  });
});
