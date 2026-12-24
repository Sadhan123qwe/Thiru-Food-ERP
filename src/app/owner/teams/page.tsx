import type { Metadata } from "next";
import { UsersRound } from "lucide-react";
import { EmptyState, PageHeader, TextLink } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { activeEmployees } from "@/modules/employees/service";
import { listTeams } from "@/modules/teams/service";
import { TeamDialog } from "./team-dialog";

export const metadata: Metadata = { title: "Teams" };

export default async function TeamsPage() {
  const actor = await ownerPage();
  const [teams, employees] = await Promise.all([listTeams(actor), activeEmployees(actor)]);
  return (
    <>
      <PageHeader title="Teams" description="Give an order to a whole team in one step. Every member then sees it and can report on it.">{employees.length > 0 ? <TeamDialog employees={employees} /> : null}</PageHeader>
      <Card>
        {teams.length === 0 ? (
          <EmptyState icon={UsersRound} title="No teams yet">{employees.length > 0 ? "Add a team and choose its members." : <>Add <TextLink href="/owner/employees">employees</TextLink> first, then put them into a team.</>}</EmptyState>
        ) : (
          <Table>
            <THead><tr><Th>Team</Th><Th>Members</Th><Th numeric>Open orders</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
            <TBody>
              {teams.map((team) => {
                // Somebody who is inactive stays a member, so they must stay on the list too.
                const inactive = team.members.filter((m) => m.status !== "ACTIVE");
                return (
                  <tr key={team.id}>
                    <Td><p className="font-medium">{team.teamName}</p>{team.notes ? <p className="text-soft">{team.notes}</p> : null}</Td>
                    <Td>{team.members.map((m) => (m.status === "ACTIVE" ? m.fullName : `${m.fullName} (inactive)`)).join(", ")}</Td>
                    <Td numeric>{team.openOrders}</Td>
                    <Td><StatusBadge status={team.isActive ? "ACTIVE" : "INACTIVE"} /></Td>
                    <Td className="text-right">
                      <TeamDialog employees={[...employees, ...inactive.map((m) => ({ id: m.id, fullName: `${m.fullName} (inactive)` }))]} team={{ id: team.id, teamName: team.teamName, notes: team.notes, isActive: team.isActive, employeeIds: team.members.map((m) => m.id), openOrders: team.openOrders }} />
                    </Td>
                  </tr>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
