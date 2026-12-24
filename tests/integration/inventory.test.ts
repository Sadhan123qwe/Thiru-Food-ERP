import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db, inTransaction } from "@/lib/db";
import { cancelPurchase, createPurchase, getPurchase, postPurchase, updatePurchase } from "@/modules/purchases/service";
import { adjustMaterialStock, listMaterials, lowStockMaterials } from "@/modules/raw-materials/service";
import { applyMaterialMovement } from "@/services/material-stock.service";
import { code, expectBalanced, material, owner, purchase, store, supplier, unit } from "./fixtures";

describe("purchases", () => {
  it("keeps drafts out of stock and adds stock on posting", async () => {
    const boss = await owner();
    const rice = await material(boss);
    const draft = await purchase(boss, [{ materialId: rice.id, kg: "10" }], false);
    expect(await store(rice.id)).toBe(0);
    await postPurchase(boss, draft.id);
    expect(await store(rice.id)).toBe(10_000);
    await expectBalanced();
  });

  it("posts once, even when requests repeat or race", async () => {
    const boss = await owner();
    const rice = await material(boss);
    const draft = await purchase(boss, [{ materialId: rice.id, kg: "2.5" }], false);
    await Promise.all([1, 2, 3, 4].map(() => postPurchase(boss, draft.id)));
    expect(await store(rice.id)).toBe(2_500);
    expect(await db.materialStockMovement.count({ where: { purchaseId: draft.id } })).toBe(1);
  });

  it("returns the first purchase when a form is sent twice with the same key", async () => {
    const boss = await owner();
    const rice = await material(boss);
    const key = randomUUID();
    const results = await Promise.all([1, 2, 3].map(() => purchase(boss, [{ materialId: rice.id, kg: "1" }], true, key)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(await store(rice.id)).toBe(1_000);
  });

  it("calculates line totals exactly and freezes a posted purchase", async () => {
    const boss = await owner();
    const [rice, kg] = [await material(boss), await unit("kg")];
    const input = {
      supplierId: (await supplier(boss)).id, purchaseDate: "2026-01-15", invoiceNumber: "A-1", notes: null,
      items: [
        { rawMaterialId: rice.id, quantity: "0.7", unitId: kg.id, unitPrice: "0.1", expiryDate: null, supplierBatchNumber: null },
        { rawMaterialId: rice.id, quantity: "3", unitId: kg.id, unitPrice: null, expiryDate: null, supplierBatchNumber: null },
      ],
    };
    const posted = await createPurchase(boss, { ...input, post: true });
    expect(posted.totalAmount.toString()).toBe("0.07");
    expect(await store(rice.id)).toBe(3_700);
    await expect(updatePurchase(boss, posted.id, input)).rejects.toEqual(code("NOT_EDITABLE"));
  });

  it("cancels with reversal rows and keeps the original movement", async () => {
    const boss = await owner();
    const rice = await material(boss);
    const posted = await purchase(boss, [{ materialId: rice.id, kg: "5" }]);
    await Promise.all([cancelPurchase(boss, posted.id, "Wrong supplier"), cancelPurchase(boss, posted.id, "Wrong supplier")]);
    expect(await store(rice.id)).toBe(0);
    const rows = await db.materialStockMovement.findMany({ where: { purchaseId: posted.id }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => r.movementType)).toEqual(["PURCHASE", "REVERSAL"]);
    expect(rows[1]!.reversalOfId).toBe(rows[0]!.id);
    await expect(postPurchase(boss, posted.id)).rejects.toEqual(code("PURCHASE_CANCELLED"));
    await expectBalanced();
  });

  it("refuses to cancel once the stock is gone, and changes nothing", async () => {
    const boss = await owner();
    const [rice, dal, kg] = [await material(boss), await material(boss), await unit("kg")];
    const posted = await purchase(boss, [{ materialId: rice.id, kg: "5" }, { materialId: dal.id, kg: "5" }]);
    await adjustMaterialStock(boss, dal.id, { direction: "OUT", quantity: "1", unitId: kg.id, reason: "DAMAGED", batchId: null, expiryDate: null, notes: null });
    await expect(cancelPurchase(boss, posted.id, "Mistake")).rejects.toEqual(code("INSUFFICIENT_STOCK"));
    expect(await store(rice.id)).toBe(5_000);
    expect(await store(dal.id)).toBe(4_000);
    expect((await getPurchase(boss, posted.id)).status).toBe("POSTED");
    await expectBalanced();
  });

  it("rejects a unit of another dimension", async () => {
    const boss = await owner();
    const [rice, litre] = [await material(boss), await unit("L")];
    await expect(
      createPurchase(boss, {
        supplierId: (await supplier(boss)).id, purchaseDate: "2026-01-15", invoiceNumber: null, notes: null, post: true,
        items: [{ rawMaterialId: rice.id, quantity: "1", unitId: litre.id, unitPrice: null, expiryDate: null, supplierBatchNumber: null }],
      }),
    ).rejects.toEqual(code("INCOMPATIBLE_UNITS"));
  });
});

describe("stock safety", () => {
  it("never goes negative when many requests compete for the last stock", async () => {
    const boss = await owner();
    const [rice, kg] = [await material(boss), await unit("kg")];
    await purchase(boss, [{ materialId: rice.id, kg: "5" }]);
    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => adjustMaterialStock(boss, rice.id, { direction: "OUT", quantity: "1", unitId: kg.id, reason: "STOCK_COUNT", batchId: null, expiryDate: null, notes: null })),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
    expect(await store(rice.id)).toBe(0);
    await expectBalanced();
  });

  it("rolls back every change when a transaction fails halfway", async () => {
    const boss = await owner();
    const rice = await material(boss);
    await purchase(boss, [{ materialId: rice.id, kg: "1" }]);
    await expect(
      inTransaction(async (tx) => {
        await applyMaterialMovement(tx, boss.userId, { type: "ADJUSTMENT_OUT", rawMaterialId: rice.id, quantityBase: "500", key: "rollback-test" });
        throw new Error("power cut");
      }),
    ).rejects.toThrow("power cut");
    expect(await store(rice.id)).toBe(1_000);
    expect(await db.materialStockMovement.count({ where: { rawMaterialId: rice.id } })).toBe(1);
    await expectBalanced();
  });

  it("keeps the ledger append-only and balances non-negative at database level", async () => {
    const boss = await owner();
    const rice = await material(boss);
    await purchase(boss, [{ materialId: rice.id, kg: "1" }]);
    await expect(db.materialStockMovement.updateMany({ where: { rawMaterialId: rice.id }, data: { quantityBase: "9" } })).rejects.toThrow(/append-only/);
    await expect(db.materialStockMovement.deleteMany({ where: { rawMaterialId: rice.id } })).rejects.toThrow(/append-only/);
    await expect(db.materialStockBalance.updateMany({ where: { rawMaterialId: rice.id }, data: { quantityBase: "-1" } })).rejects.toThrow();
    await expect(db.materialBatchBalance.updateMany({ where: { rawMaterialId: rice.id }, data: { quantityBase: "-1" } })).rejects.toThrow();
  });

  it("records adjustments with a reason and ignores a repeated key", async () => {
    const boss = await owner();
    const [rice, kg] = [await material(boss), await unit("kg")];
    const input = { direction: "IN" as const, quantity: "3", unitId: kg.id, reason: "OPENING_STOCK" as const, batchId: null, expiryDate: null, notes: null, idempotencyKey: randomUUID() };
    await adjustMaterialStock(boss, rice.id, input);
    await adjustMaterialStock(boss, rice.id, input);
    expect(await store(rice.id)).toBe(3_000);
    await expect(adjustMaterialStock(boss, rice.id, { ...input, idempotencyKey: randomUUID(), reason: "OTHER" })).rejects.toEqual(code("NOTES_REQUIRED"));
  });

  it("flags low and empty materials", async () => {
    const boss = await owner();
    const rice = await material(boss, "5");
    await purchase(boss, [{ materialId: rice.id, kg: "5" }]);
    expect((await lowStockMaterials(boss)).map((m) => m.id)).toContain(rice.id);
    const { rows } = await listMaterials(boss, { q: rice.materialName });
    expect(rows[0]).toMatchObject({ level: "LOW", unitCode: "g" });
    await purchase(boss, [{ materialId: rice.id, kg: "1" }]);
    expect((await lowStockMaterials(boss)).map((m) => m.id)).not.toContain(rice.id);
  });
});
