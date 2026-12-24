import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page";
import { ownerPage } from "@/lib/auth/page";
import { dateString, localTime } from "@/lib/dates";
import { orNotFound } from "@/lib/page-data";
import { activeEmployees } from "@/modules/employees/service";
import { getPlan } from "@/modules/production-plans/service";
import { productOptions } from "@/modules/products/service";
import { activeTeams } from "@/modules/teams/service";
import { PlanForm } from "../../plan-form";

export const metadata: Metadata = { title: "Edit plan" };

export default async function EditPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const plan = await orNotFound(id, () => getPlan(actor, id), notFound);
  if (plan.status !== "DRAFT") redirect(`/owner/production/plans/${id}`);
  const [products, teams, employees] = await Promise.all([productOptions(actor), activeTeams(actor), activeEmployees(actor)]);
  return (
    <>
      <PageHeader title={`Edit ${plan.planNumber}`} description="Saving uses the recipes that are active now." back={{ href: `/owner/production/plans/${id}`, label: plan.planNumber }} />
      <PlanForm
        products={products} teams={teams} employees={employees} defaultDate={dateString(plan.productionDate)}
        plan={{
          id, productionDate: dateString(plan.productionDate), title: plan.title ?? "", notes: plan.notes ?? "",
          orders: plan.orders.filter((o) => o.status === "DRAFT").map((o) => ({
            productId: o.productId, targetPackets: String(o.targetPackets), priority: o.priority, start: localTime(o.plannedStartAt), end: localTime(o.plannedEndAt),
            instructions: o.instructions ?? "", teamIds: o.teams.map((t) => t.team.id), employeeIds: o.assignments.filter((a) => a.isDirect).map((a) => a.employeeId),
          })),
        }}
      />
    </>
  );
}
