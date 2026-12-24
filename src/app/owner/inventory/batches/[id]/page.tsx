import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MaterialLedgerTable } from "@/components/shared/material-ledger-table";
import { EmptyState, PageHeader, TextLink } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, Details } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { dateString, formatDate } from "@/lib/dates";
import { formatMoney, formatQuantity } from "@/lib/format";
import { orNotFound } from "@/lib/page-data";
import { getBatch } from "@/modules/material-batches/service";
import { EditBatchDialog } from "./edit-dialog";

export const metadata: Metadata = { title: "Raw material batch" };

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const batch = await orNotFound(id, () => getBatch(actor, id), notFound);
  const unit = batch.rawMaterial.baseUnit.code;
  const item = batch.purchaseItem;
  const left = batch.inStore.plus(batch.inProduction).greaterThan(0);
  const quantity = (value: Parameters<typeof formatQuantity>[0]) => formatQuantity(value, unit);
  return (
    <>
      <PageHeader
        title={batch.batchNumber} description={batch.rawMaterial.materialName} back={{ href: "/owner/inventory/batches", label: "Batches" }}
        badge={<StatusBadge status={item?.purchase.status === "CANCELLED" ? "CANCELLED" : left ? batch.state : "USED_UP"} />}
      >
        <EditBatchDialog batch={{ id, expiryDate: batch.expiryDate ? dateString(batch.expiryDate) : "", supplierBatchNumber: batch.supplierBatchNumber ?? "", totalPrice: batch.totalPrice?.toString() ?? "", notes: batch.notes ?? "", fromPurchase: item !== null }} />
      </PageHeader>
      <div className="space-y-6">
        <Card>
          <CardBody className="pt-5">
            <Details
              items={[
                ["In store", <span key="s" className="text-xl">{quantity(batch.inStore)}</span>],
                ["In production", <span key="p" className="text-xl">{quantity(batch.inProduction)}</span>],
                ["Received", <span key="r" className="text-xl">{quantity(batch.receivedQuantityBase)}</span>],
                ["Expiry date", batch.expiryDate ? formatDate(batch.expiryDate) : "Not entered"],
                ["Material", <TextLink key="m" href={`/owner/inventory/raw-materials/${batch.rawMaterial.id}`}>{batch.rawMaterial.materialName}</TextLink>],
                ["Received on", formatDate(batch.receivedDate)],
                ["Price", batch.totalPrice === null ? "Not entered" : `${formatMoney(batch.totalPrice)}${item?.unitPrice ? ` (${formatMoney(item.unitPrice)} / ${item.unit.code})` : ""}`],
                ["Supplier batch", batch.supplierBatchNumber],
                ...(item ? ([["Purchase", <TextLink key="b" href={`/owner/purchases/${item.purchase.id}`}>{item.purchase.purchaseNumber}</TextLink>], ["Supplier", item.purchase.supplier.supplierName]] as [string, React.ReactNode][]) : []),
                ...(batch.notes ? ([["Notes", batch.notes]] as [string, React.ReactNode][]) : []),
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Used in these products" description="Every production order that got material from this batch. The order number is the batch number of the finished packets." />
          {batch.usedIn.length === 0 ? <EmptyState title="Not used yet" /> : (
            <Table>
              <THead><tr><Th>Date</Th><Th>Finished product</Th><Th numeric>Good packets</Th><Th numeric>Allocated</Th><Th numeric>Used</Th><Th numeric>Returned</Th><Th numeric>Wasted</Th><Th numeric>Remaining</Th></tr></THead>
              <TBody>
                {batch.usedIn.map((row) => (
                  <tr key={row.order.id}>
                    <Td className="whitespace-nowrap">{formatDate(row.order.productionPlan.productionDate)}</Td>
                    <Td><TextLink href={`/owner/production/orders/${row.order.id}`}>{row.order.productNameSnapshot}</TextLink><p className="flex flex-wrap items-center gap-2 text-soft">{row.order.orderNumber}<StatusBadge status={row.order.status} /></p></Td>
                    <Td numeric className="font-medium">{row.order.completedGoodPackets.toLocaleString("en-IN")}</Td>
                    <Td numeric>{quantity(row.issued)}</Td><Td numeric>{quantity(row.used)}</Td><Td numeric>{quantity(row.returned)}</Td><Td numeric>{quantity(row.wasted)}</Td><Td numeric>{quantity(row.held)}</Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
        <Card>
          <CardHeader title="Movements" description="Every change to this batch, newest first." />
          <MaterialLedgerTable rows={batch.movements.map((m) => ({ ...m, rawMaterial: batch.rawMaterial, batch: { id, batchNumber: batch.batchNumber } }))} showMaterial={false} showBatch={false} />
        </Card>
      </div>
    </>
  );
}
