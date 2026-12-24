import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AssignedTo } from "@/components/shared/assigned-to";
import { PageHeader } from "@/components/shared/page";
import { PrintButton } from "@/components/shared/print-button";
import { ProductionSheet } from "@/components/shared/production-sheet";
import { Card, CardBody, Details } from "@/components/ui/card";
import { ownerPage } from "@/lib/auth/page";
import { formatDate } from "@/lib/dates";
import { formatNumber } from "@/lib/format";
import { orNotFound } from "@/lib/page-data";
import { getOrder } from "@/modules/production-orders/service";

export const metadata: Metadata = { title: "Production sheet" };

export default async function SheetPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const order = await orNotFound(id, () => getOrder(actor, id), notFound);
  return (
    <>
      <PageHeader title={order.productNameSnapshot} back={{ href: `/owner/production/orders/${id}`, label: order.orderNumber }}><PrintButton label="Print sheet" /></PageHeader>
      <div className="space-y-6">
        <Card><CardBody className="pt-5"><Details items={[
          ["Order", order.orderNumber], ["Date", formatDate(order.productionPlan.productionDate)], ["Target", `${order.targetPackets} packets`],
          ["Packet size", `${formatNumber(order.packetSizeSnapshot)} ${order.packetUnitCodeSnapshot}`], ["Assigned to", <AssignedTo key="a" teams={order.teams} assignments={order.assignments.filter((a) => a.isActive)} />],
        ]} /></CardBody></Card>
        <ProductionSheet materials={order.materials.map((m) => ({ ...m, batches: order.batches.filter((b) => b.rawMaterialId === m.rawMaterialId) }))} recipe={order.recipeVersion} notes={order.instructions} />
      </div>
    </>
  );
}
