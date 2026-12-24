import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { AssignedTo } from "@/components/shared/assigned-to";
import { PageHeader, TextLink } from "@/components/shared/page";
import { PrintButton } from "@/components/shared/print-button";
import { RequirementsTable } from "@/components/shared/requirements-table";
import { PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, Details } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDate, localTime } from "@/lib/dates";
import { orNotFound } from "@/lib/page-data";
import { activeEmployees } from "@/modules/employees/service";
import { getPlan, hasShortage } from "@/modules/production-plans/service";
import { productOptions } from "@/modules/products/service";
import { activeTeams } from "@/modules/teams/service";
import { AddOrderDialog } from "./add-order-dialog";
import { AssignDialog } from "../../orders/order-dialogs";

export const metadata: Metadata = { title: "Production plan" };

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const plan = await orNotFound(id, () => getPlan(actor, id), notFound);
  const [products, teams, employees] = await Promise.all([productOptions(actor), activeTeams(actor), activeEmployees(actor)]);
  const open = plan.status === "DRAFT" || plan.status === "ACTIVE";
  const short = open && hasShortage(plan.requirements);
  return (
    <>
      <PageHeader title={plan.title ?? plan.planNumber} description={`Production on ${formatDate(plan.productionDate)}`} back={{ href: "/owner/production/plans", label: "Daily production plan" }} badge={<StatusBadge status={plan.status} />}>
        <PrintButton />
        {open ? <ConfirmAction label="Cancel plan" variant="danger-outline" danger title={`Cancel ${plan.planNumber}?`} description="All orders of this plan are cancelled. This is possible only while no production has started and no material is issued." path={`/api/production-plans/${id}/cancel`} reason="Why is it cancelled?" confirmLabel="Cancel plan" success="Plan cancelled" /> : null}
        {plan.status === "ACTIVE" ? <AddOrderDialog planId={id} products={products} teams={teams} employees={employees} /> : null}
        {plan.status === "DRAFT" ? (
          <>
            <Button asChild variant="secondary"><Link href={`/owner/production/plans/${id}/edit`}>Edit plan</Link></Button>
            <ActivatePlan id={id} short={short} />
          </>
        ) : null}
      </PageHeader>
      <div className="space-y-6">
        {short ? (
          <div className="flex gap-3 rounded-card bg-warn-tint px-5 py-4 text-warn">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" />
            <p><strong>Some ingredients are short.</strong> See the table below. Record a purchase or lower a target{plan.status === "DRAFT" ? ", or activate with a written reason" : ""}.</p>
          </div>
        ) : null}
        <Card>
          <CardBody className="pt-5">
            <Details items={[
              ["Plan number", plan.planNumber], ["Created by", plan.createdBy.name],
              ...(plan.notes ? ([["Notes", plan.notes]] as [string, string][]) : []),
              ...(plan.shortageOverrideReason ? ([["Activated despite shortage", plan.shortageOverrideReason]] as [string, string][]) : []),
            ]} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Orders" />
          <Table>
            <THead><tr><Th>Product</Th><Th>Recipe</Th><Th numeric>Target</Th><Th numeric>Good</Th><Th numeric>Rejected</Th><Th>Assigned to</Th><Th>Finish by</Th><Th>Status</Th></tr></THead>
            <TBody>
              {plan.orders.map((order) => (
                <tr key={order.id}>
                  <Td><TextLink href={`/owner/production/orders/${order.id}`}>{order.productNameSnapshot}</TextLink><p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-soft"><span className="whitespace-nowrap">{order.orderNumber}</span><PriorityBadge priority={order.priority} /></p></Td>
                  <Td className="whitespace-nowrap">Version {order.recipeVersion.versionNumber}{plan.status === "DRAFT" && order.recipeVersion.status !== "ACTIVE" ? <p className="text-warn">A newer version is active. Edit and save to use it.</p> : null}</Td>
                  <Td numeric>{order.targetPackets}</Td><Td numeric>{order.completedGoodPackets}</Td><Td numeric>{order.rejectedPackets}</Td>
                  <Td>
                    <div className="mb-1"><AssignedTo teams={order.teams} assignments={order.assignments} /></div>
                    {order.status !== "COMPLETED" && order.status !== "CANCELLED" ? <AssignDialog orderId={order.id} teams={teams} employees={employees} assignedTeams={order.teams.map((t) => t.team.id)} assigned={order.assignments.filter((a) => a.isDirect).map((a) => a.employeeId)} compact /> : null}
                  </Td>
                  <Td>{localTime(order.plannedEndAt) || "–"}</Td>
                  <Td><StatusBadge status={order.status} /></Td>
                </tr>
              ))}
            </TBody>
          </Table>
        </Card>
        {plan.requirements.length > 0 ? (
          <Card>
            <CardHeader title="Ingredients for the whole plan" description="Each product's need and the combined need, compared with what is in the store now.">
              {plan.status === "ACTIVE" ? <Button asChild variant="secondary" size="sm"><Link href="/owner/production/allocation">Issue material</Link></Button> : null}
            </CardHeader>
            <RequirementsTable rows={plan.requirements} showIssued={plan.status !== "DRAFT"} />
          </Card>
        ) : null}
      </div>
    </>
  );
}

function ActivatePlan({ id, short }: { id: string; short: boolean }) {
  return short ? (
    <ConfirmAction
      label="Activate anyway" variant="primary" title="Activate with a shortage?" path={`/api/production-plans/${id}/activate`} reason="Why do you want to continue?" reasonField="shortageOverrideReason"
      description="There is not enough material in the store. Your reason is saved with the plan. Material still cannot be issued until it has arrived." confirmLabel="Activate plan" success="Plan activated"
    />
  ) : (
    <ConfirmAction label="Activate plan" variant="primary" title="Activate this plan?" path={`/api/production-plans/${id}/activate`} description="The orders become visible to the assigned employees and material can be issued." confirmLabel="Activate plan" success="Plan activated" />
  );
}
