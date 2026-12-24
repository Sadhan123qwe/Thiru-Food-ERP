import { invalid } from "@/domain/errors";
import type { Actor } from "@/lib/auth/actor";
import type { Tx } from "@/lib/db";
import { lock } from "@/services/locks";

/** Locked teams cannot change their members until the order that uses them is saved. */
export async function lockTeams(tx: Tx, teamIds: string[]): Promise<void> {
  for (const teamId of [...new Set(teamIds)].sort()) await lock(tx, "team", teamId);
}

export async function assertActiveTeams(tx: Tx, teamIds: string[]): Promise<void> {
  const found = await tx.productionTeam.count({ where: { id: { in: teamIds }, isActive: true } });
  if (found !== new Set(teamIds).size) throw invalid("TEAM_INACTIVE", "Only active teams can be assigned.");
}

/**
 * Brings production_assignments, which alone decides who may open an order, in line with
 * the employees chosen personally plus the active members of the order's teams.
 * Without `chosen` the personal choices stay as they are. The caller must hold the order lock.
 */
export async function syncAssignments(tx: Tx, actor: Actor, orderId: string, chosen?: string[], notes: string | null = null): Promise<void> {
  const [current, members] = await Promise.all([
    tx.productionAssignment.findMany({ where: { productionOrderId: orderId } }),
    tx.productionTeamMember.findMany({ where: { employee: { status: "ACTIVE" }, team: { orders: { some: { productionOrderId: orderId } } } }, select: { employeeId: true } }),
  ]);
  const direct = new Set(chosen ?? current.filter((a) => a.isActive && a.isDirect).map((a) => a.employeeId));
  const wanted = new Set([...direct, ...members.map((m) => m.employeeId)]);

  await tx.productionAssignment.updateMany({
    where: { productionOrderId: orderId, isActive: true, employeeId: { notIn: [...wanted] } },
    data: { isActive: false, isDirect: false },
  });
  for (const employeeId of wanted) {
    const row = current.find((a) => a.employeeId === employeeId);
    const isDirect = direct.has(employeeId);
    if (row?.isActive && row.isDirect === isDirect) continue;
    const started = row?.isActive ? {} : { isActive: true, assignedAt: new Date(), assignedById: actor.userId, notes };
    await tx.productionAssignment.upsert({
      where: { productionOrderId_employeeId: { productionOrderId: orderId, employeeId } },
      create: { productionOrderId: orderId, employeeId, assignedById: actor.userId, isDirect, notes },
      update: { ...started, isDirect },
    });
  }
}

/** After a change of members: closed orders keep the people who worked on them. The caller must hold the team locks. */
export async function syncOpenOrders(tx: Tx, actor: Actor, teamIds: string[]): Promise<void> {
  const open = { status: { notIn: ["COMPLETED", "CANCELLED"] as ("COMPLETED" | "CANCELLED")[] } };
  const orders = await tx.productionOrder.findMany({ where: { ...open, teams: { some: { teamId: { in: teamIds } } } }, orderBy: { id: "asc" }, select: { id: true } });
  for (const { id } of orders) {
    await lock(tx, "order", id);
    if (await tx.productionOrder.findFirst({ where: { id, ...open }, select: { id: true } })) await syncAssignments(tx, actor, id);
  }
}
