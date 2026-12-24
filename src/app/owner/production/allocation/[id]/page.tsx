import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { IssuedItems } from "@/components/shared/issued-items";
import { EmptyState, PageHeader } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardHeader } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { canIssueMaterial } from "@/domain/order-state";
import { ownerPage } from "@/lib/auth/page";
import { formatDate, formatDateTime } from "@/lib/dates";
import { batchOption } from "@/lib/batch-label";
import { orNotFound } from "@/lib/page-data";
import { storeBatches } from "@/modules/material-batches/service";
import { getOrder } from "@/modules/production-orders/service";
import { unitOptions } from "@/modules/units/options";
import { IssueForm } from "./issue-form";

export const metadata: Metadata = { title: "Issue material" };

export default async function AllocateOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const [order, units] = await Promise.all([orNotFound(id, () => getOrder(actor, id), notFound), unitOptions()]);
  if (!canIssueMaterial(order.status)) redirect(`/owner/production/orders/${id}`);
  const batches = await storeBatches(actor, order.materials.map((m) => m.rawMaterialId));
  const complete = order.materials.every((m) => m.remainingToIssue.isZero());
  return (
    <>
      <PageHeader title={`Issue material: ${order.productNameSnapshot}`} description={`${order.orderNumber}, ${order.targetPackets} packets on ${formatDate(order.productionPlan.productionDate)}`} back={{ href: "/owner/production/allocation", label: "Material allocation" }} badge={<StatusBadge status={order.status} />}>
        {order.status === "PLANNED" ? (
          <ConfirmAction label="Allow start without full issue" title="Allow production to start?" description="Not every ingredient is fully issued. Your decision and reason are stored with the order. You can still issue the rest later." path={`/api/production-orders/${id}/material-exception`} reason="Reason" confirmLabel="Allow start" success="Production may start" />
        ) : null}
      </PageHeader>
      <div className="space-y-6">
        {/* A new key after every issue: fresh quantities and, above all, a fresh request key. A partial issue does not change the order itself. */}
        <IssueForm
          key={order.materialIssues.map((i) => i.id + i.status).join()} orderId={id} units={units} complete={complete}
          materials={order.materials.map((m) => ({
            rawMaterialId: m.rawMaterialId, materialName: m.materialName, unitCode: m.unitCode, required: m.required.toString(), available: m.available.toString(),
            issued: m.issued.toString(), remaining: m.remainingToIssue.toString(), shortage: m.shortage.toString(),
            batches: batches.filter((b) => b.rawMaterialId === m.rawMaterialId).map((b) => batchOption(b, m.unitCode)),
          }))}
        />
        <Card>
          <CardHeader title="Issued so far" />
          {order.materialIssues.length === 0 ? <EmptyState title="Nothing issued yet" /> : (
            <Table>
              <THead><tr><Th>Issue</Th><Th>When</Th><Th>Material</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
              <TBody>
                {order.materialIssues.map((issue) => (
                  <tr key={issue.id}>
                    <Td>{issue.issueNumber}</Td><Td>{formatDateTime(issue.postedAt ?? issue.createdAt)}</Td>
                    <Td><IssuedItems issue={issue} />{issue.notes ? <p className="text-soft">{issue.notes}</p> : null}</Td>
                    <Td><StatusBadge status={issue.status} /></Td>
                    <Td className="text-right">{issue.status === "CANCELLED" ? null : <ConfirmAction label="Cancel issue" size="sm" variant="ghost" danger title={`Cancel ${issue.issueNumber}?`} description="The material goes back to the store. This is refused if some of it was already used." path={`/api/material-issues/${issue.id}/cancel`} reason="Why is it cancelled?" confirmLabel="Cancel issue" success="Issue cancelled" />}</Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
