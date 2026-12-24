import { describe, expect, it } from "vitest";
import { z } from "zod";
import { optionalDate, optionalId, optionalLocalDateTime, optionalMoney, optionalText, positiveQuantity } from "@/lib/validation";
import { createEmployeeInput } from "@/modules/employees/service";
import { planInput } from "@/modules/production-plans/service";
import { createProductInput } from "@/modules/products/service";
import { purchaseInput } from "@/modules/purchases/service";
import { recipeInput } from "@/modules/recipes/service";
import { supplierInput } from "@/modules/suppliers/service";

const ID = "7b0f7d0e-4c9b-4d5e-9d0a-3c1b7a1f2e44";

describe("optional fields", () => {
  it.each(Object.entries({ optionalDate, optionalId, optionalLocalDateTime, optionalMoney, optionalText: optionalText() }))("%s may be missing, null or empty", (_name, schema) => {
    const object = z.object({ field: schema as z.ZodType });
    for (const input of [{}, { field: null }, { field: "" }, { field: undefined }]) expect(object.parse(input)).toEqual({ field: null });
    expect(object.safeParse({ field: "x".repeat(3000) }).success).toBe(false);
  });

  it("the smallest documented requests are accepted", () => {
    expect(supplierInput.parse({ supplierName: "A" })).toMatchObject({ supplierName: "A", email: null, isActive: true });
    expect(createEmployeeInput.safeParse({ fullName: "A" }).success).toBe(true);
    expect(createProductInput.safeParse({ productName: "A", packetSize: 1, packetSizeUnitId: ID }).success).toBe(true);
    expect(recipeInput.safeParse({ ingredients: [{ rawMaterialId: ID, quantityPerPacket: "1", unitId: ID }] }).success).toBe(true);
    expect(purchaseInput.safeParse({ supplierId: ID, purchaseDate: "2026-01-31", items: [{ rawMaterialId: ID, quantity: "1", unitId: ID }] }).success).toBe(true);
    expect(planInput.safeParse({ productionDate: "2026-01-31", orders: [{ productId: ID, targetPackets: 5 }] }).success).toBe(true);
  });
});

describe("messages for wrong optional values", () => {
  it.each([
    ["date", optionalDate, "2026-02-30", "This date does not exist."],
    ["id", optionalId, "zz", "Choose an option from the list."],
    ["time", optionalLocalDateTime, "zz", "Enter a date and time."],
    ["amount", optionalMoney, "1.234", "Enter an amount of 0 or more, with up to 2 decimals."],
    ["e-mail", supplierInput.shape.email, "nope", "Enter a valid e-mail address."],
  ] as const)("%s", (_name, schema, value, message) => {
    expect((schema as z.ZodType).safeParse(value).error?.issues[0]?.message).toBe(message);
  });
});

describe("quantities and dates", () => {
  it.each(["0", "-1", "1e3", "1.23456", "abc", "", " ", "1,5", "Infinity", "12345678901"])("refuses the quantity %j", (value) => {
    expect(positiveQuantity.safeParse(value).success).toBe(false);
  });
  it("keeps decimals exact and refuses dates that do not exist", () => {
    expect(positiveQuantity.parse("0.1")).toBe("0.1");
    expect(optionalDate.safeParse("2026-02-30").success).toBe(false);
  });
});
