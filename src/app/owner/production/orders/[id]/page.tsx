import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { AssignedTo } from "@/components/shared/assigned-to";
import { IssuedItems } from "@/components/shared/issued-items";
import { EmptyState, PageHeader, TextLink } from "@/components/shared/page";
import { Badge, PriorityBadge, StatusBadge, statusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, Details } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { canCancel, canComplete, canIssueMaterial, isOpen } from "@/domain/order-state";
import { heldInProduction, isReconciled, suggestLeftover } from "@/domain/production";
import { ownerPage } from "@/lib/auth/page";
import { dateString, formatDate, formatDateTime, localTime } from "@/lib/dates";
import { formatQuantity, packets } from "@/lib/format";
import { orNotFound } from "@/lib/page-data";
import { activeEmployees } from "@/modules/employees/service";
import { getOrder } from "@/modules/production-orders/service";
import { activeTeams } from "@/modules/teams/service";
import { AssignDialog, CompleteDialog, EditOrderDialog, OverproductionDialog, SettleDialog } from "../order-dialogs";

export const metadata: Metadata = { title: "Production order" };

const ACTIONS: Record<string, string> = {
  ORDER_CREATED: "Order added to the plan", ORDER_UPDATED: "Order changed", ORDER_ASSIGNED: "Assignment changed", ORDER_CANCELLED: "Order cancelled", ORDER_COMPLETED: "Order completed", ORDER_REOPENED: "Order reopened",
  MATERIAL_ISSUED: "Material issued", MATERIAL_ISSUE_CANCELLED: "Material issue cancelled", MATERIAL_EXCEPTION_AUTHORISED: "Start allowed before full issue", OVERPRODUCTION_AUTHORISED: "Extra packets allowed",
  PRODUCTION_STARTED: "Production started", PRODUCTION_RESUMED: "Production resumed", REPORT_SUBMITTED: "Report submitted", REPORT_APPROVED: "Report approved, packets released for sale", REPORT_REJECTED: "Report rejected and reversed", HELD_MATERIAL_SETTLED: "Remaining material settled",
};
function detail(values: unknown): string {
  const v = (values ?? {}) as Record<string, unknown>;
  const parts = [v.reportNumber ?? v.issueNumber, v.good !== undefined ? `${v.good} good, ${v.rejected} rejected` : null, v.extraPackets ? `${v.extraPackets} extra packets` : null, v.reason ?? v.shortfallReason];
  return parts.filter(Boolean).join(". ");
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const order = await orNotFound(id, () => getOrder(actor, id), notFound);
  const [employees, teams] = await Promise.all([activeEmployees(actor), activeTeams(actor)]);
  const status = order.status;
  const assigned = order.assignments.filter((a) => a.isActive);
  const heldRows = order.materials.filter((m) => m.held.greaterThan(0)).map((m) => ({ rawMaterialId: m.rawMaterialId, materialName: m.materialName, unitCode: m.unitCode, held: m.held.toString() }));
  const packetsMade = order.completedGoodPackets + order.rejectedPackets;
  const leftovers = order.materials.filter((m) => m.held.greaterThan(0)).map((m) => {
    const { consumed, returned } = suggestLeftover(m, packetsMade);
    return { rawMaterialId: m.rawMaterialId, materialName: m.materialName, unitCode: m.unitCode, held: m.held.toString(), used: consumed.toString(), returned: returned.toString() };
  });
  const batches = order.materials.flatMap((material) => order.batches.filter((b) => b.rawMaterialId === material.rawMaterialId).map((b) => ({ ...b, material })));
  const outstanding = order.materials.some((m) => m.remainingToIssue.greaterThan(0));
  const toReview = order.reports.filter((r) => r.status === "SUBMITTED").length;
  const missing = order.targetPackets - order.completedGoodPackets;

  return (
    <>
      <PageHeader title={order.productNameSnapshot} description={`${order.orderNumber}, planned for ${formatDate(order.productionPlan.productionDate)}`} back={{ href: "/owner/production/orders", label: "Production monitoring" }} badge={<><StatusBadge status={status} /><PriorityBadge priority={order.priority} /></>}>
        <Button asChild variant="secondary"><Link href={`/owner/production/orders/${id}/sheet`}>Production sheet</Link></Button>
        {isOpen(status) ? (
          <>
            <EditOrderDialog order={{ id, date: dateString(order.productionPlan.productionDate), targetPackets: order.targetPackets, targetLocked: !(status === "DRAFT" || status === "PLANNED") || order.materialIssues.some((i) => i.status === "POSTED"), priority: order.priority, instructions: order.instructions, start: localTime(order.plannedStartAt), end: localTime(order.plannedEndAt) }} />
            <AssignDialog orderId={id} teams={teams} employees={employees} assignedTeams={order.teams.map((t) => t.teamId)} assigned={assigned.filter((a) => a.isDirect).map((a) => a.employeeId)} />
          </>
        ) : null}
        {canIssueMaterial(status) ? <Button asChild variant={outstanding && !canComplete(status) ? "primary" : "secondary"}><Link href={`/owner/production/allocation/${id}`}>Issue material</Link></Button> : null}
        {canComplete(status) ? <><OverproductionDialog orderId={id} />{/* New figures need a fresh suggestion. */}<CompleteDialog key={leftovers.map((m) => m.held + m.used).join()} orderId={id} missing={missing} leftovers={leftovers} toReview={toReview} /></> : null}
        {status === "COMPLETED" ? <ConfirmAction label="Reopen order" title="Reopen this order?" description="Employees can report on it again. This is recorded in the history." path={`/api/production-orders/${id}/reopen`} reason="Why is it reopened?" confirmLabel="Reopen order" success="Order reopened" /> : null}
        {canCancel(status) ? (
          <ConfirmAction label="Cancel order" variant="danger-outline" danger title="Cancel this order?" path={`/api/production-orders/${id}/cancel`} body={{ returnMaterials: heldRows.length > 0 }}
            description={heldRows.length ? `All issued material goes back to the store: ${heldRows.map((m) => `${m.materialName} ${formatQuantity(m.held, m.unitCode)}`).join(", ")}.` : "No material has been issued yet."} reason="Why is it cancelled?" confirmLabel="Cancel order" success="Order cancelled" />
        ) : null}
      </PageHeader>
      <div className="space-y-6">
        <Card>
          <CardBody className="space-y-5 pt-5">
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[["Target", order.targetPackets], ["Good", order.completedGoodPackets], ["Rejected", order.rejectedPackets], ["Remaining", isOpen(status) ? order.remaining : 0]].map(([label, value]) => (
                <div key={label}><dt className="text-sm text-soft">{label}</dt><dd className="text-3xl font-semibold tabular-nums">{value}</dd></div>
              ))}
            </dl>
            <Details items={[
              ["Assigned to", <AssignedTo key="a" teams={order.teams} assignments={assigned} />],
              ["Recipe", <TextLink key="r" href={`/owner/recipes/${order.recipeVersionId}`}>Version {order.recipeVersion.versionNumber}</TextLink>],
              ["Plan", <TextLink key="p" href={`/owner/production/plans/${order.productionPlanId}`}>{order.productionPlan.planNumber}</TextLink>],
              ["Finish by", formatDateTime(order.plannedEndAt)], ["Started", formatDateTime(order.actualStartAt)], ["Completed", formatDateTime(order.actualCompletedAt)],
              ...(order.overproductionAllowance ? ([["Extra packets allowed", order.overproductionAllowance]] as [string, React.ReactNode][]) : []),
              ...(order.instructions ? ([["Notes for the employees", order.instructions]] as [string, React.ReactNode][]) : []),
              ...(order.shortfallReason ? ([["Shortfall reason", order.shortfallReason]] as [string, React.ReactNode][]) : []),
              ...(order.cancelReason ? ([["Cancelled because", order.cancelReason]] as [string, React.ReactNode][]) : []),
              ...(order.materialExceptionReason ? ([["Start allowed before full issue", `${order.materialExceptionReason} (${order.materialExceptionBy?.name}, ${formatDateTime(order.materialExceptionAt)})`]] as [string, React.ReactNode][]) : []),
            ]} />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Material reconciliation" description="Allocated = used + returned + wasted + remaining in production.">
            {heldRows.length > 0 && status !== "PLANNED" ? <SettleDialog orderId={id} held={heldRows} /> : null}
          </CardHeader>
          <Table>
            <THead><tr><Th>Ingredient</Th><Th numeric>Required</Th><Th numeric>Allocated</Th><Th numeric>Used</Th><Th numeric>Returned</Th><Th numeric>Wasted</Th><Th numeric>Remaining</Th><Th>Check</Th></tr></THead>
            <TBody>
              {order.materials.map((m) => (
                <tr key={m.rawMaterialId}>
                  <Td className="font-medium">{m.materialName}</Td>
                  {[m.required, m.issued, m.consumed, m.returned, m.wasted].map((value, i) => <Td key={i} numeric>{formatQuantity(value, m.unitCode)}</Td>)}
                  <Td numeric className={!isOpen(status) && m.held.greaterThan(0) ? "font-semibold text-warn" : "font-medium"}>{formatQuantity(m.held, m.unitCode)}</Td>
                  <Td>{isReconciled(m, m.held) ? <Badge tone="ok">Adds up</Badge> : <Badge tone="bad">Difference {formatQuantity(heldInProduction(m).minus(m.held), m.unitCode)}</Badge>}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
        </Card>
        {batches.length > 0 ? (
          <Card>
            <CardHeader title="Raw material batches used" description={`These batches went into finished product batch ${order.orderNumber}.`} />
            <Table>
              <THead><tr><Th>Ingredient</Th><Th>Batch</Th><Th>Expiry date</Th><Th numeric>Allocated</Th><Th numeric>Used</Th><Th numeric>Returned</Th><Th numeric>Wasted</Th><Th numeric>Remaining</Th></tr></THead>
              <TBody>
                {batches.map((b) => (
                  <tr key={b.batchId}>
                    <Td className="font-medium">{b.material.materialName}</Td>
                    <Td className="whitespace-nowrap"><TextLink href={`/owner/inventory/batches/${b.batchId}`}>{b.batchNumber}</TextLink>{b.supplierBatchNumber ? <p className="text-soft">Supplier: {b.supplierBatchNumber}</p> : null}</Td>
                    <Td className="whitespace-nowrap">{formatDate(b.expiryDate)}</Td>
                    {[b.issued, b.consumed, b.returned, b.wasted, b.held].map((value, i) => <Td key={i} numeric>{formatQuantity(value, b.material.unitCode)}</Td>)}
                  </tr>
                ))}
              </TBody>
            </Table>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="Production reports" description="A sent report books the material, and its packets wait for you. They can be sold only after you approve the report. Rejecting takes everything back." />
          {order.reports.length === 0 ? <EmptyState title="No reports yet" /> : (
            <ul className="divide-y border-t">
              {order.reports.map((report) => (
                <li key={report.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-medium">{report.goodPacketsProduced} good, {report.rejectedPackets} rejected <StatusBadge status={report.status} />{report.replacedBy ? <StatusBadge status="CORRECTED" /> : null}</p>
                      <p className="text-sm text-soft">{report.employee.fullName}, {formatDateTime(report.submittedAt)}, {report.reportNumber}{report.replacesReport ? `, corrects ${report.replacesReport.reportNumber}` : ""}{report.replacedBy ? `, corrected by ${report.replacedBy.reportNumber}` : ""}</p>
                      {report.status === "SUBMITTED" && report.goodPacketsProduced > 0 ? <p className="text-sm font-medium text-warn">{packets(report.goodPacketsProduced)} not for sale yet</p> : null}
                    </div>
                    <div className="flex gap-2 print:hidden">
                      {report.status === "SUBMITTED" ? <ConfirmAction label="Approve" size="sm" title={`Approve ${report.reportNumber}?`} description={report.goodPacketsProduced > 0 ? `${packets(report.goodPacketsProduced)} become available for sale.` : "Confirms the figures. There are no good packets to release."} path={`/api/production-reports/${report.id}/approve`} confirmLabel="Approve report" success="Report approved. The packets can be sold." /> : null}
                      {(report.status === "SUBMITTED" || report.status === "APPROVED") && isOpen(status) ? <ConfirmAction label="Reject" size="sm" variant="danger-outline" danger title={`Reject ${report.reportNumber}?`} description={`${report.status === "APPROVED" ? "Its packets are taken out of finished stock again" : "Its packets never become available for sale"}, and its material goes back to “remaining in production”. The employee can then send a corrected report.`} path={`/api/production-reports/${report.id}/reject`} reason="What is wrong with it?" confirmLabel="Reject and reverse" success="Report rejected and reversed" /> : null}
                    </div>
                  </div>
                  {report.materials.length > 0 ? (
                    <ul className="mt-2 text-sm">
                      {report.materials.map((m) => {
                        const unit = m.rawMaterial.baseUnit.code;
                        const parts = [m.actualConsumedBase.greaterThan(0) && `${formatQuantity(m.actualConsumedBase, unit)} used`, m.returnedBase.greaterThan(0) && `${formatQuantity(m.returnedBase, unit)} returned`, m.wastedBase.greaterThan(0) && `${formatQuantity(m.wastedBase, unit)} wasted (${m.wastageReason})`].filter(Boolean);
                        return <li key={m.id}><span className="text-soft">{m.rawMaterial.materialName}:</span> {parts.join(", ")}</li>;
                      })}
                    </ul>
                  ) : null}
                  {report.notes ? <p className="mt-2 text-sm">“{report.notes}”</p> : null}
                  {report.reviewNotes ? <p className="mt-2 text-sm text-soft">Review by {report.reviewedBy?.name}: {report.reviewNotes}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {order.materialIssues.length > 0 ? (
          <Card>
            <CardHeader title="Material issues" />
            <Table>
              <THead><tr><Th>Issue</Th><Th>When</Th><Th>Material</Th><Th>Status</Th></tr></THead>
              <TBody>
                {order.materialIssues.map((issue) => (
                  <tr key={issue.id}>
                    <Td>{issue.issueNumber}<p className="text-soft">{issue.issuedBy.name}</p></Td><Td className="whitespace-nowrap">{formatDateTime(issue.postedAt ?? issue.createdAt)}</Td>
                    <Td className="min-w-52"><IssuedItems issue={issue} />{issue.notes ? <p className="text-soft">{issue.notes}</p> : null}</Td>
                    <Td><StatusBadge status={issue.status} />{issue.cancelReason ? <p className="text-soft">{issue.cancelReason}</p> : null}</Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="History" />
          {order.history.length === 0 ? <EmptyState title="No activity yet" /> : (
            <ol className="divide-y border-t text-sm">
              {order.history.map((entry) => (
                <li key={entry.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-5 py-2.5">
                  <span><span className="font-medium">{ACTIONS[entry.action] ?? statusLabel(entry.action)}</span> <span className="text-soft">{detail(entry.newValues)}</span></span>
                  <span className="text-soft">{entry.user?.name}, {formatDateTime(entry.createdAt)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </>
  );
}
