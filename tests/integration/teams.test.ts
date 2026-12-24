import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { myOrder, myOrders } from "@/modules/employee-workspace/service";
import { setEmployeeStatus } from "@/modules/employees/service";
import { assignEmployees, cancelOrder, completeOrder, getOrder, reopenOrder } from "@/modules/production-orders/service";
import { activatePlan, getPlan, updatePlan } from "@/modules/production-plans/service";
import { createTeam, listTeams, updateTeam } from "@/modules/teams/service";
import { today } from "@/lib/dates";
import { approveAll, code, employee, issue, material, owner, plan, planLine, product, purchase, report, startedOrder, tag, team } from "./fixtures";

async function setting() {
  const boss = await owner();
  const [a, b, c] = [await employee(boss), await employee(boss), await employee(boss)];
  const rice = await material(boss);
  await purchase(boss, [{ materialId: rice.id, kg: "50" }]);
  const mix = await product(boss, [{ materialId: rice.id, grams: "200" }]);
  return { boss, a, b, c, rice, mix };
}
const assigned = async (orderId: string) => (await db.productionAssignment.findMany({ where: { productionOrderId: orderId, isActive: true } })).map((x) => x.employeeId).sort();
const ids = (...people: { employeeId: string }[]) => people.map((p) => p.employeeId).sort();

describe("assigning orders", () => {
  it("goes to one employee, several employees, a whole team, or a mix", async () => {
    const { boss, a, b, c, mix } = await setting();
    const crew = await team(boss, [a.employeeId, b.employeeId]);
    const { id, orders } = await plan(boss, [
      planLine(mix.id, 1, [a.employeeId]), planLine(mix.id, 1, [a.employeeId, c.employeeId]), planLine(mix.id, 1, [], [crew.id]), planLine(mix.id, 1, [c.employeeId], [crew.id]),
    ]);
    expect(await Promise.all(orders.map((o) => assigned(o.id)))).toEqual([ids(a), ids(a, c), ids(a, b), ids(a, b, c)]);
    await activatePlan(boss, id);
    expect((await myOrders(b)).map((o) => o.id).sort()).toEqual([orders[2]!.id, orders[3]!.id].sort());
    await expect(myOrder(b, orders[0]!.id)).rejects.toEqual(code("NOT_FOUND"));
    // Colleagues are shown by name, nothing more.
    expect((await myOrder(b, orders[3]!.id)).colleagues.sort()).toEqual([a.name, c.name].sort());
  });

  it("replaces employees and teams of an open order", async () => {
    const { boss, a, b, c, mix } = await setting();
    const crew = await team(boss, [a.employeeId, b.employeeId]);
    const { id, orders } = await plan(boss, [planLine(mix.id, 5, [c.employeeId])]);
    await activatePlan(boss, id);
    const orderId = orders[0]!.id;
    await assignEmployees(boss, orderId, { employeeIds: [], teamIds: [crew.id], notes: null });
    expect(await assigned(orderId)).toEqual(ids(a, b));
    await expect(myOrder(c, orderId)).rejects.toEqual(code("NOT_FOUND"));
    // Someone chosen personally stays when the team goes.
    await assignEmployees(boss, orderId, { employeeIds: [a.employeeId], teamIds: [crew.id], notes: null });
    await assignEmployees(boss, orderId, { employeeIds: [a.employeeId], teamIds: [], notes: null });
    expect(await assigned(orderId)).toEqual(ids(a));
    expect((await getOrder(boss, orderId)).teams).toEqual([]);
  });

  it("keeps the teams of a draft plan when it is saved again", async () => {
    const { boss, a, b, mix } = await setting();
    const crew = await team(boss, [a.employeeId, b.employeeId]);
    const draft = await plan(boss, [planLine(mix.id, 5, [], [crew.id])]);
    await updatePlan(boss, draft.id, { productionDate: today(), title: null, notes: null, orders: [planLine(mix.id, 6, [], [crew.id])] });
    const saved = await getPlan(boss, draft.id);
    expect(saved.orders[0]!.teams.map((t) => t.team.id)).toEqual([crew.id]);
    expect(await assigned(saved.orders[0]!.id)).toEqual(ids(a, b));
  });
});

describe("changing a team", () => {
  it("moves open orders to the new members at once and leaves finished orders alone", async () => {
    const { boss, a, b, c, rice, mix } = await setting();
    const crew = await team(boss, [a.employeeId, b.employeeId]);
    const { id, orders } = await plan(boss, [planLine(mix.id, 1, [], [crew.id]), planLine(mix.id, 1, [], [crew.id]), planLine(mix.id, 1, [], [crew.id])]);
    await activatePlan(boss, id);
    const [open, done, cancelled] = orders.map((o) => o.id) as [string, string, string];
    await cancelOrder(boss, cancelled, { reason: "Not needed", returnMaterials: false });
    await issue(boss, done, [{ materialId: rice.id, grams: "200" }]);
    await db.productionOrder.update({ where: { id: done }, data: { status: "IN_PROGRESS" } });
    await report(a, done, 1, 0, []);
    await approveAll(boss, done);
    await completeOrder(boss, done, { shortfallReason: null, leftovers: [], heldMaterial: "RETURN" });

    await updateTeam(boss, crew.id, { teamName: crew.teamName, notes: null, isActive: true, employeeIds: [b.employeeId, c.employeeId] });
    expect(await assigned(open)).toEqual(ids(b, c));
    expect(await assigned(done)).toEqual(ids(a, b));
    expect(await assigned(cancelled)).toEqual(ids(a, b));
    await reopenOrder(boss, done, "One more packet");
    expect(await assigned(done)).toEqual(ids(b, c));
  });

  it("follows employees who leave and come back", async () => {
    const { boss, a, b, mix } = await setting();
    const crew = await team(boss, [a.employeeId, b.employeeId]);
    const { orders } = await plan(boss, [planLine(mix.id, 1, [], [crew.id])]);
    await setEmployeeStatus(boss, b.employeeId, "INACTIVE");
    expect(await assigned(orders[0]!.id)).toEqual(ids(a));
    await setEmployeeStatus(boss, b.employeeId, "ACTIVE");
    expect(await assigned(orders[0]!.id)).toEqual(ids(a, b));
  });

  it("never misses an order that is created at the same moment", async () => {
    const { boss, a, b, c, mix } = await setting();
    for (let i = 0; i < 4; i++) {
      const crew = await team(boss, [a.employeeId, b.employeeId]);
      const [draft] = await Promise.all([
        plan(boss, [planLine(mix.id, 1, [], [crew.id])]),
        updateTeam(boss, crew.id, { teamName: crew.teamName, notes: null, isActive: true, employeeIds: [c.employeeId] }),
      ]);
      expect(await assigned(draft.orders[0]!.id)).toEqual(ids(c));
    }
  });

  it("refuses inactive teams, inactive members, empty teams and double names", async () => {
    const { boss, a, b, mix } = await setting();
    const crew = await team(boss, [a.employeeId]);
    const values = { teamName: crew.teamName, notes: null, isActive: true, employeeIds: [a.employeeId] };
    await expect(createTeam(boss, values)).rejects.toMatchObject({ code: "P2002" });
    await setEmployeeStatus(boss, b.employeeId, "INACTIVE");
    await expect(createTeam(boss, { ...values, teamName: tag(), employeeIds: [b.employeeId] })).rejects.toEqual(code("EMPLOYEE_INACTIVE"));
    const { orders } = await plan(boss, [planLine(mix.id, 1, [], [crew.id])]);
    await updateTeam(boss, crew.id, { ...values, isActive: false });
    await expect(plan(boss, [planLine(mix.id, 1, [], [crew.id])])).rejects.toEqual(code("TEAM_INACTIVE"));
    // An order that already has the team can still be changed.
    await assignEmployees(boss, orders[0]!.id, { employeeIds: [], teamIds: [crew.id], notes: null });
    expect((await listTeams(boss)).find((t) => t.id === crew.id)).toMatchObject({ isActive: false, members: [{ id: a.employeeId }] });
  });
});

describe("a shared order", () => {
  it("shows each employee only their own reports", async () => {
    const { boss, worker, orderId } = await startedOrder();
    const other = await employee(boss);
    const crew = await team(boss, [worker.employeeId, other.employeeId]);
    await assignEmployees(boss, orderId, { employeeIds: [], teamIds: [crew.id], notes: null });
    await report(worker, orderId, 7, 0, []);
    const seen = await myOrder(other, orderId);
    expect(seen.reports).toEqual([]);
    expect(seen).toMatchObject({ completedGoodPackets: 7, colleagues: [worker.name] });
  });
});
