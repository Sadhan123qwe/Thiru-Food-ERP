import { z } from "zod";
import { invalid, notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { db, inTransaction, type Tx } from "@/lib/db";
import { id, optionalText, requiredText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";
import { lock } from "@/services/locks";
import { syncOpenOrders } from "./assign";

export const teamInput = z.object({
  teamName: requiredText("Team name", 80),
  notes: optionalText(500),
  isActive: z.boolean().default(true),
  employeeIds: z.array(id).min(1, "Choose at least one employee.").max(50),
});

const members = {
  members: { orderBy: { employee: { fullName: "asc" } }, select: { employee: { select: { id: true, fullName: true, status: true } } } },
} as const;

export async function listTeams(actor: Actor) {
  requireOwner(actor);
  const teams = await db.productionTeam.findMany({
    orderBy: [{ isActive: "desc" }, { teamName: "asc" }],
    include: { ...members, _count: { select: { orders: { where: { productionOrder: { status: { notIn: ["DRAFT", "COMPLETED", "CANCELLED"] } } } } } } },
  });
  return teams.map(({ _count, ...team }) => ({ ...team, members: team.members.map((m) => m.employee), openOrders: _count.orders }));
}

/** Teams that can be put on an order, with the members who would get it. */
export async function activeTeams(actor: Actor) {
  requireOwner(actor);
  const teams = await db.productionTeam.findMany({ where: { isActive: true }, orderBy: { teamName: "asc" }, include: members });
  return teams.map((team) => ({
    id: team.id, teamName: team.teamName,
    members: team.members.filter((m) => m.employee.status === "ACTIVE").map((m) => ({ id: m.employee.id, fullName: m.employee.fullName })),
  }));
}
export type TeamOption = Awaited<ReturnType<typeof activeTeams>>[number];

export async function getTeam(actor: Actor, teamId: string) {
  requireOwner(actor);
  const team = await db.productionTeam.findUnique({ where: { id: teamId }, include: members });
  if (!team) throw notFound("This team");
  return { ...team, members: team.members.map((m) => m.employee) };
}

async function assertEmployees(tx: Tx, employeeIds: string[], alreadyIn: string[] = []): Promise<string[]> {
  const wanted = [...new Set(employeeIds)];
  const added = wanted.filter((employeeId) => !alreadyIn.includes(employeeId));
  const active = await tx.employee.count({ where: { id: { in: added }, status: "ACTIVE" } });
  if (active !== added.length) throw invalid("EMPLOYEE_INACTIVE", "Only active employees can join a team.");
  return wanted;
}

export async function createTeam(actor: Actor, input: z.output<typeof teamInput>) {
  requireOwner(actor);
  const teamId = await inTransaction(async (tx) => {
    const employeeIds = await assertEmployees(tx, input.employeeIds);
    const team = await tx.productionTeam.create({
      data: { teamName: input.teamName, notes: input.notes, isActive: input.isActive, members: { create: employeeIds.map((employeeId) => ({ employeeId })) } },
    });
    await writeAudit(tx, actor, "TEAM_CREATED", "ProductionTeam", team.id, { new: input });
    return team.id;
  });
  return getTeam(actor, teamId);
}

/** New members see the team's open orders at once; members who left no longer do. */
export async function updateTeam(actor: Actor, teamId: string, input: z.output<typeof teamInput>) {
  requireOwner(actor);
  await inTransaction(async (tx) => {
    await lock(tx, "team", teamId);
    const before = await tx.productionTeam.findUniqueOrThrow({ where: { id: teamId }, include: { members: { select: { employeeId: true } } } });
    const current = before.members.map((m) => m.employeeId);
    const wanted = await assertEmployees(tx, input.employeeIds, current);
    await tx.productionTeamMember.deleteMany({ where: { teamId, employeeId: { notIn: wanted } } });
    await tx.productionTeamMember.createMany({ data: wanted.filter((employeeId) => !current.includes(employeeId)).map((employeeId) => ({ teamId, employeeId })) });
    await tx.productionTeam.update({ where: { id: teamId }, data: { teamName: input.teamName, notes: input.notes, isActive: input.isActive } });
    await syncOpenOrders(tx, actor, [teamId]);
    await writeAudit(tx, actor, "TEAM_UPDATED", "ProductionTeam", teamId, {
      old: { teamName: before.teamName, notes: before.notes, isActive: before.isActive, employeeIds: current }, new: input,
    });
  });
  return getTeam(actor, teamId);
}
