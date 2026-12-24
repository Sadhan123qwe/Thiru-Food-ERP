import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { hashPassword } from "@/lib/auth/password";
import { destroyOtherSessions } from "@/lib/auth/session";
import { parseDate } from "@/lib/dates";
import { db, inTransaction } from "@/lib/db";
import { pageArgs } from "@/lib/pagination";
import { enumFilter, optionalDate, optionalText, pageQuery, requiredText, searchText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { passwordField, usernameField } from "@/modules/auth/service";
import { nextCode } from "@/modules/numbering/service";
import { lockTeams, syncOpenOrders } from "@/modules/teams/assign";

const details = {
  fullName: requiredText("Name", 120),
  phone: optionalText(30),
  address: optionalText(300),
  joiningDate: optionalDate,
  notes: optionalText(),
};
export const loginDetails = z.object({ username: usernameField, password: passwordField });
export const createEmployeeInput = z.object({ ...details, employeeCode: optionalText(30), login: loginDetails.nullish() });
export const updateEmployeeInput = z.object({ ...details, employeeCode: requiredText("Employee code", 30) });
export const employeeStatusInput = z.object({ status: z.enum(["ACTIVE", "INACTIVE"]) });
export const employeeQuery = z.object({ ...pageQuery, q: searchText, status: enumFilter(["ACTIVE", "INACTIVE"]) });

const withLogin = {
  user: { select: { id: true, username: true, isActive: true, lastLoginAt: true } },
} satisfies Prisma.EmployeeInclude;

export async function listEmployees(actor: Actor, query: Partial<z.output<typeof employeeQuery>> = {}) {
  requireOwner(actor);
  const { page, pageSize, skip, take } = pageArgs(query);
  const where: Prisma.EmployeeWhereInput = {
    status: query.status,
    OR: query.q
      ? [
          { fullName: { contains: query.q, mode: "insensitive" } },
          { employeeCode: { contains: query.q, mode: "insensitive" } },
          { phone: { contains: query.q } },
        ]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    db.employee.findMany({
      where,
      orderBy: [{ status: "asc" }, { fullName: "asc" }],
      skip,
      take,
      include: {
        ...withLogin,
        _count: {
          select: {
            assignments: {
              where: { isActive: true, productionOrder: { status: { in: ["PLANNED", "MATERIALS_ISSUED", "IN_PROGRESS", "PARTIALLY_COMPLETED"] } } },
            },
          },
        },
      },
    }),
    db.employee.count({ where }),
  ]);
  return { rows, total, page, pageSize };
}

export async function activeEmployees(actor: Actor) {
  requireOwner(actor);
  return db.employee.findMany({
    where: { status: "ACTIVE" },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, employeeCode: true },
  });
}

export async function getEmployee(actor: Actor, id: string) {
  requireOwner(actor);
  const employee = await db.employee.findUnique({ where: { id }, include: withLogin });
  if (!employee) throw notFound("This employee");
  return employee;
}

export async function createEmployee(actor: Actor, input: z.output<typeof createEmployeeInput>) {
  requireOwner(actor);
  const passwordHash = input.login ? await hashPassword(input.login.password) : null;
  return inTransaction(async (tx) => {
    const employeeCode =
      input.employeeCode ??
      (await nextCode(tx, "EMP", async (code) => (await tx.employee.count({ where: { employeeCode: code } })) > 0));
    const employee = await tx.employee.create({
      data: {
        employeeCode,
        fullName: input.fullName,
        phone: input.phone,
        address: input.address,
        joiningDate: input.joiningDate ? parseDate(input.joiningDate) : null,
        notes: input.notes,
        user:
          input.login && passwordHash
            ? { create: { name: input.fullName, username: input.login.username, passwordHash, role: "EMPLOYEE" } }
            : undefined,
      },
      include: withLogin,
    });
    await writeAudit(tx, actor, "EMPLOYEE_CREATED", "Employee", employee.id, {
      new: { employeeCode, fullName: employee.fullName, username: employee.user?.username },
    });
    return employee;
  });
}

export async function updateEmployee(actor: Actor, id: string, input: z.output<typeof updateEmployeeInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const before = await tx.employee.findUnique({ where: { id } });
    if (!before) throw notFound("This employee");
    const employee = await tx.employee.update({
      where: { id },
      data: { ...input, joiningDate: input.joiningDate ? parseDate(input.joiningDate) : null },
      include: withLogin,
    });
    if (employee.user) await tx.user.update({ where: { id: employee.user.id }, data: { name: input.fullName } });
    await writeAudit(tx, actor, "EMPLOYEE_UPDATED", "Employee", id, { old: before, new: input });
    return employee;
  });
}

/** Deactivating ends every session of that employee at once, and takes them off the orders of their teams. */
export async function setEmployeeStatus(actor: Actor, id: string, status: "ACTIVE" | "INACTIVE") {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const before = await tx.employee.findUnique({ where: { id }, include: withLogin });
    if (!before) throw notFound("This employee");
    if (before.status === status) return before;
    if (before.user) {
      await tx.user.update({ where: { id: before.user.id }, data: { isActive: status === "ACTIVE" } });
      if (status === "INACTIVE") await destroyOtherSessions(tx, before.user.id);
    }
    const teamIds = (await tx.productionTeamMember.findMany({ where: { employeeId: id }, select: { teamId: true } })).map((m) => m.teamId);
    await lockTeams(tx, teamIds);
    const employee = await tx.employee.update({ where: { id }, data: { status }, include: withLogin });
    await syncOpenOrders(tx, actor, teamIds);
    await writeAudit(tx, actor, "EMPLOYEE_STATUS_CHANGED", "Employee", id, { old: { status: before.status }, new: { status } });
    return employee;
  });
}

/** Creates the login, or replaces username and password when one exists. */
export async function setEmployeeLogin(actor: Actor, id: string, input: z.output<typeof loginDetails>) {
  requireOwner(actor);
  const passwordHash = await hashPassword(input.password);
  return inTransaction(async (tx) => {
    const employee = await tx.employee.findUnique({ where: { id }, include: withLogin });
    if (!employee) throw notFound("This employee");
    if (employee.user) {
      await tx.user.update({
        where: { id: employee.user.id },
        data: { username: input.username, passwordHash, failedLoginAttempts: 0, lockedUntil: null },
      });
      await destroyOtherSessions(tx, employee.user.id);
    } else {
      await tx.user.create({
        data: {
          name: employee.fullName,
          username: input.username,
          passwordHash,
          role: "EMPLOYEE",
          employeeId: id,
          isActive: employee.status === "ACTIVE",
        },
      });
    }
    await writeAudit(tx, actor, employee.user ? "EMPLOYEE_LOGIN_RESET" : "EMPLOYEE_LOGIN_CREATED", "Employee", id, {
      new: { username: input.username },
    });
    return tx.employee.findUniqueOrThrow({ where: { id }, include: withLogin });
  });
}
