import { beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth/actor";
import { actorFromToken } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { listAudit } from "@/modules/audit/service";
import { changePassword, login, resetOwnerPassword } from "@/modules/auth/service";
import { myOrder, myOrders } from "@/modules/employee-workspace/service";
import * as employees from "@/modules/employees/service";
import * as finishedGoods from "@/modules/finished-goods/service";
import * as batches from "@/modules/material-batches/service";
import * as issues from "@/modules/material-issues/service";
import * as plans from "@/modules/production-plans/service";
import * as orders from "@/modules/production-orders/service";
import * as reports from "@/modules/production-reports/service";
import * as products from "@/modules/products/service";
import * as purchases from "@/modules/purchases/service";
import * as materials from "@/modules/raw-materials/service";
import * as recipes from "@/modules/recipes/service";
import * as handovers from "@/modules/sales-handover/service";
import * as settings from "@/modules/settings/service";
import * as suppliers from "@/modules/suppliers/service";
import * as teams from "@/modules/teams/service";
import * as units from "@/modules/units/service";
import { code, employee, owner, report, startedOrder } from "./fixtures";

describe("employees are refused everything that belongs to the owner", () => {
  let worker: Actor;
  beforeAll(async () => {
    worker = await employee(await owner());
  });

  // Every exported service function that takes an actor, minus those meant for employees.
  const employeeFunctions = new Set(["createReport", "updateReport", "submitReport", "discardReport", "myReports", "listOrderReports", "startProduction", "assertAssigned", "orderMaterials", "listUnits", "unitMap", "getSettings", "createOrderInside", "planRequirements", "assertStockOrOverride", "refreshPlanStatus", "hasShortage", "batchState"]);
  const modules = { employees, finishedGoods, issues, plans, orders, reports, products, purchases, materials, recipes, handovers, settings, suppliers, units, batches, teams };
  const cases = Object.entries(modules).flatMap(([name, module]) =>
    Object.entries(module)
      .filter(([key, value]) => typeof value === "function" && !employeeFunctions.has(key))
      .map(([key, value]) => [`${name}.${key}`, value as (...args: unknown[]) => Promise<unknown>] as const),
  );

  it("covers the whole service surface", () => expect(cases.length).toBeGreaterThan(63));
  it.each(cases)("%s", async (_name, run) => {
    await expect((async () => run(worker, crypto.randomUUID(), {}))()).rejects.toEqual(code("FORBIDDEN"));
  });
});

describe("order access", () => {
  it("hides orders from employees who are not assigned", async () => {
    const { boss, worker, orderId } = await startedOrder();
    const other = await employee(boss);
    expect((await myOrders(other)).length).toBe(0);
    await expect(myOrder(other, orderId)).rejects.toEqual(code("NOT_FOUND"));
    await expect(orders.startProduction(other, orderId)).rejects.toEqual(code("NOT_FOUND"));
    await expect(report(other, orderId, 1, 0, [])).rejects.toEqual(code("NOT_FOUND"));
    await expect(reports.listOrderReports(other, orderId)).rejects.toEqual(code("NOT_FOUND"));

    const draft = await report(worker, orderId, 1, 0, [], false);
    await orders.assignEmployees(boss, orderId, { employeeIds: [worker.employeeId, other.employeeId], teamIds: [], notes: null });
    await expect(reports.submitReport(other, draft.id)).rejects.toEqual(code("NOT_FOUND"));
    await expect(reports.discardReport(other, draft.id)).rejects.toEqual(code("NOT_FOUND"));
    expect((await reports.listOrderReports(other, orderId)).length).toBe(0);

    await orders.assignEmployees(boss, orderId, { employeeIds: [other.employeeId], teamIds: [], notes: null });
    await expect(reports.submitReport(worker, draft.id)).rejects.toEqual(code("NOT_FOUND"));
  });

  it("shows employees neither prices nor store balances", async () => {
    const { worker, orderId } = await startedOrder();
    const text = JSON.stringify(await myOrder(worker, orderId));
    expect(text).not.toMatch(/price|available|amount/i);
  });
});

describe("sign-in", () => {
  it("starts a session and ends it when the employee is deactivated", async () => {
    const boss = await owner();
    const worker = await employee(boss);
    const session = await login({ username: worker.username, password: "test-password" });
    expect(await actorFromToken(session.token)).toMatchObject({ role: "EMPLOYEE", employeeId: worker.employeeId });
    expect(await db.session.count({ where: { tokenHash: session.token } })).toBe(0); // Only the hash is stored.
    await employees.setEmployeeStatus(boss, worker.employeeId, "INACTIVE");
    expect(await actorFromToken(session.token)).toBeNull();
    await expect(login({ username: worker.username, password: "test-password" })).rejects.toEqual(code("ACCOUNT_INACTIVE"));
  });

  it("locks the account after repeated wrong passwords", async () => {
    const worker = await employee(await owner());
    for (let i = 0; i < 5; i++) await expect(login({ username: worker.username, password: "wrong" })).rejects.toEqual(code("INVALID_LOGIN"));
    await expect(login({ username: worker.username, password: "test-password" })).rejects.toEqual(code("TOO_MANY_ATTEMPTS"));
    await expect(login({ username: "nobody", password: "wrong" })).rejects.toEqual(code("INVALID_LOGIN"));
  });

  it("changes the password and signs out other devices", async () => {
    const worker = await employee(await owner());
    const phone = await login({ username: worker.username, password: "test-password" });
    const laptop = await login({ username: worker.username, password: "test-password" });
    await expect(changePassword(worker, { currentPassword: "nope", newPassword: "another-one" })).rejects.toEqual(code("WRONG_PASSWORD"));
    await changePassword(worker, { currentPassword: "test-password", newPassword: "another-one" }, laptop.token);
    expect(await actorFromToken(phone.token)).toBeNull();
    expect(await actorFromToken(laptop.token)).not.toBeNull();
  });
});

describe("forgotten owner password", () => {
  it("replaces the password, lifts a lock and ends every session", async () => {
    const first = await db.user.findFirstOrThrow({ where: { role: "OWNER" }, orderBy: { createdAt: "asc" } });
    await db.user.update({ where: { id: first.id }, data: { lockedUntil: new Date(Date.now() + 60_000) } });
    const { username } = await resetOwnerPassword("first-new-password");
    expect(username).toBe(first.username);
    const { token } = await login({ username, password: "first-new-password" });
    await resetOwnerPassword("second-new-password");
    expect(await actorFromToken(token)).toBeNull();
    await expect(login({ username, password: "first-new-password" })).rejects.toEqual(code("INVALID_LOGIN"));
    await expect(login({ username, password: "second-new-password" })).resolves.toBeTruthy();
  });
});

describe("audit log", () => {
  it("records important actions and never a password", async () => {
    const boss = await owner();
    const worker = await employee(boss);
    await employees.setEmployeeLogin(boss, worker.employeeId, { username: `${worker.username}x`, password: "brand-new-secret" });
    const { rows } = await listAudit(boss, { pageSize: 100 });
    expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(["EMPLOYEE_CREATED", "EMPLOYEE_LOGIN_RESET"]));
    expect(JSON.stringify(rows)).not.toMatch(/brand-new-secret|test-password|passwordHash|\$2[aby]\$/i);
    await expect(listAudit(worker)).rejects.toEqual(code("FORBIDDEN"));
  });
});
