import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { cancelIssue } from "@/modules/material-issues/service";
import { activatePlan, cancelPlan, getPlan } from "@/modules/production-plans/service";
import { authoriseMaterialException, cancelOrder, getOrder, startProduction, updateOrder } from "@/modules/production-orders/service";
import { updateRecipe } from "@/modules/recipes/service";
import {
  code, employee, expectBalanced, held, issue, material, owner, plan, planLine, product, purchase, recipeVersion, startedOrder, store,
} from "./fixtures";

const status = async (id: string) => (await db.productionOrder.findUniqueOrThrow({ where: { id } })).status;

describe("planning", () => {
  it("shows individual and combined needs and refuses a silent shortage", async () => {
    const boss = await owner();
    const rice = await material(boss);
    await purchase(boss, [{ materialId: rice.id, kg: "7" }]);
    const [a, b, c] = [
      await product(boss, [{ materialId: rice.id, grams: "200" }]),
      await product(boss, [{ materialId: rice.id, grams: "100" }]),
      await product(boss, [{ materialId: rice.id, grams: "50" }]),
    ];
    const draft = await plan(boss, [planLine(a.id, 20), planLine(b.id, 30), planLine(c.id, 40)]);
    const [need] = draft.requirements;
    expect(need!.byOrder.map((o) => o.required.toNumber())).toEqual([4000, 3000, 2000]);
    expect(need!.required.toNumber()).toBe(9000);
    expect(need!.shortage.toNumber()).toBe(2000);

    await expect(activatePlan(boss, draft.id)).rejects.toEqual(code("STOCK_SHORTAGE"));
    const active = await activatePlan(boss, draft.id, "Delivery arrives at noon");
    expect(active.shortageOverrideReason).toBe("Delivery arrives at noon");
    expect(active.orders.every((o) => o.status === "PLANNED")).toBe(true);
    expect(await store(rice.id)).toBe(7000);
    // The override does not create stock.
    await issue(boss, draft.orders[0]!.id, [{ materialId: rice.id, grams: "4000" }]);
    await issue(boss, draft.orders[1]!.id, [{ materialId: rice.id, grams: "3000" }]);
    await expect(issue(boss, draft.orders[2]!.id, [{ materialId: rice.id, grams: "2000" }])).rejects.toEqual(code("INSUFFICIENT_STOCK"));
    await expectBalanced();
  });

  it("keeps the planned recipe when the owner activates a new version", async () => {
    const boss = await owner();
    const rice = await material(boss);
    await purchase(boss, [{ materialId: rice.id, kg: "50" }]);
    const mix = await product(boss, [{ materialId: rice.id, grams: "200" }]);
    const draft = await plan(boss, [planLine(mix.id, 10)]);
    await recipeVersion(boss, mix.id, [{ materialId: rice.id, grams: "300" }]);
    await activatePlan(boss, draft.id);
    const order = await getOrder(boss, draft.orders[0]!.id);
    expect(order.recipeVersion.versionNumber).toBe(1);
    expect(order.recipeVersion.status).toBe("ARCHIVED");
    expect(order.materials[0]!.required.toNumber()).toBe(2000);
    // Changing the target recalculates from the snapshot, not from version 2.
    const changed = await updateOrder(boss, order.id, { targetPackets: 15, priority: "HIGH", instructions: null, plannedStartAt: null, plannedEndAt: null });
    expect(changed.materials[0]!.required.toNumber()).toBe(3000);
    const later = await plan(boss, [planLine(mix.id, 10)]);
    expect(later.requirements[0]!.required.toNumber()).toBe(3000);
  });

  it("freezes activated recipes in the service and in the database", async () => {
    const boss = await owner();
    const rice = await material(boss);
    const mix = await product(boss, [{ materialId: rice.id, grams: "200" }]);
    const input = { preparationInstructions: null, mixingInstructions: null, packagingInstructions: null, yieldPerPacket: null, yieldUnitId: null, activate: false, ingredients: [] };
    await expect(updateRecipe(boss, mix.recipeId, input)).rejects.toEqual(code("RECIPE_FROZEN"));
    await expect(db.recipeIngredient.updateMany({ where: { recipeVersionId: mix.recipeId }, data: { quantityPerPacketBase: "1" } })).rejects.toThrow(/cannot be changed/);
    await expect(recipeVersion(boss, mix.id, [], true)).rejects.toEqual(code("NO_INGREDIENTS"));
  });
});

describe("material issue", () => {
  it("moves stock from store to production, in parts, and only then allows a start", async () => {
    const boss = await owner();
    const worker = await employee(boss);
    const rice = await material(boss);
    await purchase(boss, [{ materialId: rice.id, kg: "10" }]);
    const mix = await product(boss, [{ materialId: rice.id, grams: "200" }]);
    const { id, orders } = await plan(boss, [planLine(mix.id, 20, [worker.employeeId])]);
    await activatePlan(boss, id);
    const orderId = orders[0]!.id;

    await issue(boss, orderId, [{ materialId: rice.id, grams: "1500" }]);
    expect(await store(rice.id)).toBe(8500);
    expect(await held(orderId, rice.id)).toBe(1500);
    expect(await status(orderId)).toBe("PLANNED");
    await expect(startProduction(worker, orderId)).rejects.toEqual(code("MATERIALS_NOT_ISSUED"));

    const second = await issue(boss, orderId, [{ materialId: rice.id, grams: "2500" }]);
    expect(await status(orderId)).toBe("MATERIALS_ISSUED");
    await cancelIssue(boss, second.id, "Wrong bag");
    expect(await status(orderId)).toBe("PLANNED");
    expect(await store(rice.id)).toBe(8500);

    await authoriseMaterialException(boss, orderId, "Rest follows after lunch");
    await startProduction(worker, orderId);
    expect(await status(orderId)).toBe("IN_PROGRESS");
    await expectBalanced();
  });

  it("needs a note to issue more than the recipe requires, and ignores a repeated request", async () => {
    const { boss, orderId, rice } = await startedOrder();
    await expect(issue(boss, orderId, [{ materialId: rice.id, grams: "100" }])).rejects.toEqual(code("OVER_ISSUE_NOTE"));
    const key = randomUUID();
    await Promise.all([1, 2, 3].map(() => issue(boss, orderId, [{ materialId: rice.id, grams: "100" }], "Spillage", key)));
    expect(await held(orderId, rice.id)).toBe(4100);
    expect(await store(rice.id)).toBe(5900);
  });

  it("does not over-issue when two orders compete for the same stock", async () => {
    const boss = await owner();
    const rice = await material(boss);
    await purchase(boss, [{ materialId: rice.id, kg: "5" }]);
    const mix = await product(boss, [{ materialId: rice.id, grams: "200" }]);
    const { id, orders } = await plan(boss, [planLine(mix.id, 20), planLine(mix.id, 20)]);
    await activatePlan(boss, id, "Test");
    const results = await Promise.allSettled(orders.map((o) => issue(boss, o.id, [{ materialId: rice.id, grams: "4000" }])));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await store(rice.id)).toBe(1000);
    await expectBalanced();
  });

  it("cancels an order only together with the return of its material", async () => {
    const boss = await owner();
    const rice = await material(boss);
    await purchase(boss, [{ materialId: rice.id, kg: "10" }]);
    const mix = await product(boss, [{ materialId: rice.id, grams: "200" }]);
    const { id, orders } = await plan(boss, [planLine(mix.id, 20)]);
    await activatePlan(boss, id);
    const orderId = orders[0]!.id;
    await issue(boss, orderId, [{ materialId: rice.id, grams: "4000" }]);
    await expect(cancelOrder(boss, orderId, { reason: "No power", returnMaterials: false })).rejects.toEqual(code("MATERIAL_OUTSTANDING"));
    await expect(cancelPlan(boss, id, "No power")).rejects.toEqual(code("MATERIAL_OUTSTANDING"));
    await cancelOrder(boss, orderId, { reason: "No power", returnMaterials: true });
    expect(await store(rice.id)).toBe(10_000);
    expect(await held(orderId, rice.id)).toBe(0);
    expect((await getPlan(boss, id)).status).toBe("CANCELLED");
    await expectBalanced();
  });
});
