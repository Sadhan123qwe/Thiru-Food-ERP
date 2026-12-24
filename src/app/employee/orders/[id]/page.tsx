import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProgressVine, VineNumber } from "@/components/brand/progress-vine";
import { PageHeader } from "@/components/shared/page";
import { PrintButton } from "@/components/shared/print-button";
import { ProductionSheet } from "@/components/shared/production-sheet";
import { PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, Details } from "@/components/ui/card";
import { canReport } from "@/domain/order-state";
import { employeePage } from "@/lib/auth/page";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { orNotFound } from "@/lib/page-data";
import { myOrder } from "@/modules/employee-workspace/service";
import { ReportList } from "../../report-list";
import { StartButton } from "./start-button";

export const metadata: Metadata = { title: "Production sheet" };

export default async function MyOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await employeePage();
  const { id } = await params;
  const order = await orNotFound(id, () => myOrder(actor, id), notFound);
  const draft = order.reports.find((r) => r.status === "DRAFT");
  const left = order.status === "COMPLETED" ? 0 : order.remaining;
  return (
    <>
      <PageHeader title={order.productNameSnapshot} description={`${order.orderNumber}, ${formatDate(order.productionPlan.productionDate)}`} back={{ href: "/employee/orders", label: "My orders" }} badge={<><StatusBadge status={order.status} label={order.status === "PLANNED" ? "Waiting for ingredients" : undefined} /><PriorityBadge priority={order.priority} /></>}><PrintButton /></PageHeader>
      <div className="space-y-5">
        <Card>
          <CardBody className="space-y-5 pt-5">
            <ProgressVine made={order.completedGoodPackets} left={left} className="mx-auto max-w-105 print:hidden">
              <VineNumber>{order.completedGoodPackets}</VineNumber>
              <p className="mt-1 text-lg leading-snug">of {order.targetPackets} packets</p>
              <p className="text-soft">{left} to go{order.rejectedPackets > 0 ? `, ${order.rejectedPackets} rejected` : ""}</p>
            </ProgressVine>
            <dl className="hidden grid-cols-4 gap-2 text-center print:grid">
              {[["Target", order.targetPackets], ["Good", order.completedGoodPackets], ["Rejected", order.rejectedPackets], ["Remaining", left]].map(([label, value]) => <div key={label}><dt className="text-sm text-soft">{label}</dt><dd className="text-3xl font-semibold tabular-nums">{value}</dd></div>)}
            </dl>
            <div className="print:hidden">
              {order.status === "PLANNED" ? <p className="rounded-control bg-info-tint px-4 py-3 text-info">The ingredients have not been fully issued yet. You can start as soon as the owner issues them.</p> : null}
              {order.status === "MATERIALS_ISSUED" ? <StartButton orderId={id} /> : null}
              {canReport(order.status) ? <Button asChild size="lg" className="w-full"><Link href={`/employee/orders/${id}/report${draft ? `?draft=${draft.id}` : ""}`}>{draft ? "Continue your draft report" : "Report progress"}</Link></Button> : null}
              {order.status === "COMPLETED" ? <p className="rounded-control bg-ok-tint px-4 py-3 text-ok">This order is completed. Thank you.</p> : null}
            </div>
            <Details className="sm:grid-cols-3 lg:grid-cols-3" items={[["Packet size", `${formatNumber(order.packetSizeSnapshot)} ${order.packetUnitCodeSnapshot}`], ["Finish by", formatDateTime(order.plannedEndAt)], ["Started", formatDateTime(order.actualStartAt)], ...(order.colleagues.length > 0 ? ([["Working with you", order.colleagues.join(", ")]] as [string, string][]) : [])]} />
          </CardBody>
        </Card>
        <ProductionSheet materials={order.materials} recipe={order.recipeVersion} notes={order.instructions} />
        {order.reports.length > 0 ? <section className="space-y-3 print:hidden"><h2 className="font-display text-3xl leading-none text-brand">My reports for this order</h2><ReportList reports={order.reports.map((r) => ({ ...r, order: { id, productName: order.productNameSnapshot, open: canReport(order.status) } }))} /></section> : null}
      </div>
    </>
  );
}
