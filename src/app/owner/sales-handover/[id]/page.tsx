import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { PageHeader, TextLink } from "@/components/shared/page";
import { PrintButton } from "@/components/shared/print-button";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, Details } from "@/components/ui/card";
import { TBody, TFoot, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDate, formatDateTime } from "@/lib/dates";
import { orNotFound } from "@/lib/page-data";
import { getHandover } from "@/modules/sales-handover/service";

export const metadata: Metadata = { title: "Sales handover" };

export default async function HandoverPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const handover = await orNotFound(id, () => getHandover(actor, id), notFound);
  const draft = handover.status === "DRAFT";
  return (
    <>
      <PageHeader title={handover.handoverNumber} back={{ href: "/owner/sales-handover", label: "Sales handover" }} badge={<StatusBadge status={handover.status} />}>
        <PrintButton />
        {handover.status !== "CANCELLED" ? <ConfirmAction label="Cancel handover" variant="danger-outline" danger title={`Cancel ${handover.handoverNumber}?`} description={draft ? "The draft is closed. Stock was never changed." : "The packets are added back to finished stock."} path={`/api/sales-handovers/${id}/cancel`} reason="Why is it cancelled?" confirmLabel="Cancel handover" success="Handover cancelled" /> : null}
        {draft ? <><Button asChild variant="secondary"><Link href={`/owner/sales-handover/${id}/edit`}>Edit</Link></Button><ConfirmAction label="Confirm handover" variant="primary" title="Confirm this handover?" description="The packets leave finished stock." path={`/api/sales-handovers/${id}/confirm`} confirmLabel="Confirm handover" success="Handover confirmed" /></> : null}
      </PageHeader>
      <div className="space-y-6">
        <Card><CardBody className="pt-5"><Details items={[
          ["Received by", handover.receivedBy], ["Date", formatDate(handover.handoverDate)], ["Handed over by", handover.handedOverBy.name], ["Confirmed", formatDateTime(handover.confirmedAt)],
          ...(handover.notes ? ([["Notes", handover.notes]] as [string, string][]) : []), ...(handover.cancelReason ? ([["Cancelled", `${formatDateTime(handover.cancelledAt)}: ${handover.cancelReason}`]] as [string, string][]) : []),
        ]} /></CardBody></Card>
        <Card>
          <CardHeader title="Packets" />
          <Table>
            <THead><tr><Th>Product</Th>{draft ? <Th numeric>Available now</Th> : null}<Th numeric>Packets</Th></tr></THead>
            <TBody>{handover.items.map((i) => <tr key={i.id}><Td><TextLink href={`/owner/finished-goods/${i.productId}`}>{i.product.productName}</TextLink></Td>{draft ? <Td numeric>{i.product.finishedGoodsBalance?.availablePackets ?? 0}</Td> : null}<Td numeric className="font-medium">{i.quantityPackets}</Td></tr>)}</TBody>
            <TFoot><tr><Td colSpan={draft ? 2 : 1}>Total</Td><Td numeric>{handover.items.reduce((n, i) => n + i.quantityPackets, 0)}</Td></tr></TFoot>
          </Table>
        </Card>
      </div>
    </>
  );
}
