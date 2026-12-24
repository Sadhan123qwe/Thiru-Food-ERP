import { describe, expect, it } from "vitest";
import { isExpired, takeFromBatches } from "@/domain/batches";
import { ORDER_STATUSES, assertReopen, assertTransition, canTransition, progressStatus } from "@/domain/order-state";
import { assertUsageWithinHeld, assertWithinTarget, finishedStock, heldInProduction, isReconciled, remainingPackets, suggestLeftover } from "@/domain/production";
import { aggregateRequirements, requiredQuantity, shortage } from "@/domain/requirements";
import { convert, fromBase, toBase, type UnitLike } from "@/domain/units";

const g: UnitLike = { code: "g", dimension: "MASS", conversionFactorToBase: "1" };
const kg: UnitLike = { code: "kg", dimension: "MASS", conversionFactorToBase: "1000" };
const litre: UnitLike = { code: "L", dimension: "VOLUME", conversionFactorToBase: "1000" };
const pc: UnitLike = { code: "pc", dimension: "COUNT", conversionFactorToBase: "1" };

describe("units", () => {
  it("converts to and from base units without rounding errors", () => {
    expect(toBase("10", kg).toString()).toBe("10000");
    expect(toBase("0.1", kg).plus(toBase("0.2", kg)).toString()).toBe("300");
    expect(fromBase("2500", kg).toString()).toBe("2.5");
    expect(convert("1.5", kg, g).toString()).toBe("1500");
  });
  it("refuses to convert between dimensions", () => {
    expect(() => convert("1", kg, litre)).toThrow(/different things/);
    expect(() => convert("1", pc, g)).toThrow(/different things/);
  });
});

describe("ingredient requirements", () => {
  it("matches the worked example: 20 packets", () => {
    expect(requiredQuantity("200", 20).toString()).toBe("4000");
    expect(requiredQuantity("50", 20).toString()).toBe("1000");
    expect(requiredQuantity("100", 20).toString()).toBe("2000");
  });
  it("keeps fractional grams exact", () => {
    expect(requiredQuantity("0.1", 3).toString()).toBe("0.3");
  });
  it("never reports a negative shortage", () => {
    expect(shortage("9000", "4000").toString()).toBe("5000");
    expect(shortage("100", "4000").toString()).toBe("0");
  });
  it("combines the same material across orders: 4 + 3 + 2 = 9 kg", () => {
    const row = (orderId: string, requiredBase: string) => ({
      orderId, label: orderId, rawMaterialId: "rice", materialName: "Rice Flour", unitCode: "g", requiredBase,
    });
    const [rice] = aggregateRequirements([row("A", "4000"), row("B", "3000"), row("C", "2000")], new Map([["rice", "7000"]]));
    expect(rice!.required.toString()).toBe("9000");
    expect(rice!.shortage.toString()).toBe("2000");
    expect(rice!.byOrder.map((o) => o.required.toString())).toEqual(["4000", "3000", "2000"]);
  });
  it("does not let over-issue on one order hide a need on another", () => {
    const base = { rawMaterialId: "rice", materialName: "Rice", unitCode: "g" };
    const [rice] = aggregateRequirements(
      [
        { ...base, orderId: "A", label: "A", requiredBase: "1000", issuedBase: "1500" },
        { ...base, orderId: "B", label: "B", requiredBase: "1000", issuedBase: "0" },
      ],
      new Map(),
    );
    expect(rice!.outstanding.toString()).toBe("1000");
    expect(rice!.shortage.toString()).toBe("1000");
  });
});

describe("production quantities", () => {
  it("calculates remaining packets", () => {
    expect(remainingPackets({ target: 20, good: 12, rejected: 1 })).toBe(7);
    expect(remainingPackets({ target: 20, good: 22, rejected: 0 })).toBe(0);
  });
  it("limits reports to the target plus authorised extra packets", () => {
    const totals = { target: 20, good: 15, rejected: 1 };
    expect(() => assertWithinTarget(totals, { good: 4, rejected: 0 })).not.toThrow();
    expect(() => assertWithinTarget(totals, { good: 4, rejected: 1 })).toThrow(/Only 4 more packets/);
    expect(() => assertWithinTarget(totals, { good: 5, rejected: 1 }, 2)).not.toThrow();
  });
  it("reconciles issued = consumed + returned + wasted + held", () => {
    const usage = { issued: "4000", consumed: "3000", returned: "600", wasted: "100" };
    expect(heldInProduction(usage).toString()).toBe("300");
    expect(isReconciled(usage, "300")).toBe(true);
    expect(isReconciled(usage, "299.9999")).toBe(false);
  });
  it("refuses to use more material than is held", () => {
    expect(() => assertUsageWithinHeld("Rice", "100", { consumed: "60", returned: "30", wasted: "10" })).not.toThrow();
    expect(() => assertUsageWithinHeld("Rice", "100", { consumed: "60", returned: "30", wasted: "10.0001" })).toThrow(/only 100/);
    expect(() => assertUsageWithinHeld("Rice", "100", { consumed: "-1", returned: "0", wasted: "0" })).toThrow(/negative/);
  });
  it("calculates finished stock", () => {
    expect(finishedStock({ opening: 10, receipts: 100, adjustmentsIn: 5, handovers: 30, adjustmentsOut: 2 })).toBe(83);
  });
});

describe("batches", () => {
  it("may still be used on the expiry date, but not a day later", () => {
    expect(isExpired("2026-12-24", "2026-12-24")).toBe(false);
    expect(isExpired("2026-12-23", "2026-12-24")).toBe(true);
    expect(isExpired(null, "2026-12-24")).toBe(false);
  });
  it("takes from the first batch until it is empty, then from the next", () => {
    const batches = [{ batchId: "a", quantity: "300" }, { batchId: "empty", quantity: "0" }, { batchId: "b", quantity: "500.5" }, { batchId: "c", quantity: "10" }];
    const { picks, missing } = takeFromBatches(batches, "800.5");
    expect(picks.map((p) => [p.batchId, p.quantity.toString()])).toEqual([["a", "300"], ["b", "500.5"]]);
    expect(missing.toString()).toBe("0");
  });
  it("says how much the batches cannot cover", () => {
    expect(takeFromBatches([{ batchId: "a", quantity: "300" }], "1000").missing.toString()).toBe("700");
    expect(takeFromBatches([], "5")).toMatchObject({ picks: [] });
  });
});

describe("leftover material when an order ends", () => {
  const suggest = (held: string, consumed: string, packets: number) => {
    const { consumed: used, returned } = suggestLeftover({ held, consumed, perPacket: "200" }, packets);
    return [used.toString(), returned.toString()];
  };
  it("returns everything when the recipe is already covered", () => {
    expect(suggest("500", "3400", 17)).toEqual(["0", "500"]);
    expect(suggest("500", "3600", 17)).toEqual(["0", "500"]);
  });
  it("counts as used what the recipe explains, never more than is held", () => {
    expect(suggest("500", "3200", 17)).toEqual(["200", "300"]);
    expect(suggest("500", "0", 17)).toEqual(["500", "0"]);
  });
});

describe("order status", () => {
  const allowed = [
    "DRAFT>PLANNED", "DRAFT>CANCELLED", "PLANNED>MATERIALS_ISSUED", "PLANNED>CANCELLED", "MATERIALS_ISSUED>IN_PROGRESS",
    "MATERIALS_ISSUED>PLANNED", "MATERIALS_ISSUED>CANCELLED", "IN_PROGRESS>PARTIALLY_COMPLETED", "IN_PROGRESS>COMPLETED",
    "PARTIALLY_COMPLETED>IN_PROGRESS", "PARTIALLY_COMPLETED>COMPLETED",
  ];
  it("allows exactly the documented transitions", () => {
    const actual = ORDER_STATUSES.flatMap((from) => ORDER_STATUSES.filter((to) => canTransition(from, to)).map((to) => `${from}>${to}`));
    expect(actual.sort()).toEqual([...allowed].sort());
  });
  it("explains a refused transition", () => {
    expect(() => assertTransition("PLANNED", "IN_PROGRESS")).toThrow(/"Planned" cannot become "In progress"/);
  });
  it("reopens only completed orders", () => {
    expect(() => assertReopen("COMPLETED", "IN_PROGRESS")).not.toThrow();
    expect(() => assertReopen("CANCELLED", "IN_PROGRESS")).toThrow();
    expect(() => assertReopen("COMPLETED", "DRAFT")).toThrow();
  });
  it("derives progress from reported packets", () => {
    expect(progressStatus(0, 0)).toBe("IN_PROGRESS");
    expect(progressStatus(0, 1)).toBe("PARTIALLY_COMPLETED");
  });
});
