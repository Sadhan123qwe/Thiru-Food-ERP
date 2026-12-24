import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { movementLabel } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { ownerPage } from "@/lib/auth/page";
import { formatDateTime } from "@/lib/dates";
import { packets } from "@/lib/format";
import { orNotFound } from "@/lib/page-data";
import { finishedLedger, finishedLedgerQuery, getFinishedGoods } from "@/modules/finished-goods/service";
import { AdjustPacketsDialog } from "./adjust-dialog";

export const metadata: Metadata = { title: "Finished stock" };

export default async function FinishedProductPage({ params, searchParams }: { params: Promise<{ productId: string }>; searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const { productId } = await params;
  const search = single(await searchParams);
  const product = await orNotFound(productId, () => getFinishedGoods(actor, productId), notFound);
  const ledger = await finishedLedger(actor, { ...finishedLedgerQuery.parse(search), productId });
  return (
    <>
      <PageHeader title={product.productName} back={{ href: "/owner/finished-goods", label: "Finished stock" }}><AdjustPacketsDialog productId={productId} /></PageHeader>
      <div className="space-y-6">
        <Card><CardBody className="grid gap-5 pt-5 sm:grid-cols-2">
          <div><p className="text-sm text-soft">Ready to sell</p><p className="text-3xl font-semibold tabular-nums">{packets(product.available)}</p></div>
          <div><p className="text-sm text-soft">Waiting for your approval</p><p className={cn("text-3xl font-semibold tabular-nums", product.held > 0 && "text-warn")}>{packets(product.held)}</p>{product.held > 0 ? <p className="text-sm text-soft">Approve the production reports to sell them.</p> : null}</div>
        </CardBody></Card>
        <Card>
          <CardHeader title="Movements" description="Every packet in and out, newest first. An approval moves packets from waiting to ready." />
          {ledger.rows.length === 0 ? <EmptyState title="No movements yet">Packets arrive here when employees submit their production reports.</EmptyState> : (
            <Table>
              <THead><tr><Th>When</Th><Th>Movement</Th><Th>Stock</Th><Th numeric>Packets</Th><Th>Reference</Th><Th>By</Th></tr></THead>
              <TBody>
                {ledger.rows.map((row) => (
                  <tr key={row.id}>
                    <Td className="whitespace-nowrap">{formatDateTime(row.createdAt)}</Td>
                    <Td><p>{movementLabel(row.movementType)}</p>{row.notes ? <p className="max-w-sm text-soft">{row.notes}</p> : null}</Td>
                    <Td className="whitespace-nowrap">{row.bucket === "HELD" ? "Waiting" : "Ready to sell"}</Td>
                    <Td numeric className={cn("font-medium", row.quantityPackets > 0 ? "text-ok" : "text-bad")}>{row.quantityPackets > 0 ? "+" : "−"}{Math.abs(row.quantityPackets)}</Td>
                    <Td>{row.salesHandover ? <TextLink href={`/owner/sales-handover/${row.salesHandover.id}`}>{row.salesHandover.handoverNumber}</TextLink> : row.productionOrder ? <TextLink href={`/owner/production/orders/${row.productionOrder.id}`}>{row.productionOrder.orderNumber}</TextLink> : row.referenceNumber ?? "–"}</Td>
                    <Td>{row.createdBy.name}</Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          )}
          <Pagination {...ledger} params={search} />
        </Card>
      </div>
    </>
  );
}
