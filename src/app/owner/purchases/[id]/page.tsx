import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { PageHeader, TextLink } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, Details } from "@/components/ui/card";
import { TBody, TFoot, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatMoney, formatNumber, formatQuantity } from "@/lib/format";
import { orNotFound } from "@/lib/page-data";
import { getPurchase } from "@/modules/purchases/service";

export const metadata: Metadata = { title: "Purchase" };

export default async function PurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const purchase = await orNotFound(id, () => getPurchase(actor, id), notFound);
  return (
    <>
      <PageHeader title={purchase.purchaseNumber} back={{ href: "/owner/purchases", label: "Purchases" }} badge={<StatusBadge status={purchase.status} />}>
        {purchase.status !== "CANCELLED" ? (
          <ConfirmAction
            label="Cancel purchase" variant="danger-outline" danger title={`Cancel ${purchase.purchaseNumber}?`} path={`/api/purchases/${id}/cancel`}
            description={purchase.status === "POSTED" ? "The quantities are taken out of the store again through reversal entries. This is refused if the material has already been used." : "The draft is closed. Stock was never changed."}
            reason="Why is it cancelled?" confirmLabel="Cancel purchase" success="Purchase cancelled"
          />
        ) : null}
        {purchase.status === "DRAFT" ? (
          <>
            <Button asChild variant="secondary"><Link href={`/owner/purchases/${id}/edit`}>Edit</Link></Button>
            <ConfirmAction
              label="Post purchase" variant="primary" title={`Post ${purchase.purchaseNumber}?`} path={`/api/purchases/${id}/post`}
              description="The quantities are added to the store. A posted purchase can no longer be edited, only cancelled." confirmLabel="Post and add to stock" success="Purchase posted. Stock is updated."
            />
          </>
        ) : null}
      </PageHeader>
      <div className="space-y-6">
        <Card>
          <CardBody className="pt-5">
            <Details
              items={[
                ["Supplier", purchase.supplier.supplierName], ["Purchase date", formatDate(purchase.purchaseDate)], ["Invoice number", purchase.invoiceNumber],
                ["Recorded by", purchase.createdBy.name], ["Posted", formatDateTime(purchase.postedAt)],
                ...(purchase.cancelledAt ? ([["Cancelled", `${formatDateTime(purchase.cancelledAt)}: ${purchase.cancelReason}`]] as [string, string][]) : []),
                ...(purchase.notes ? ([["Notes", purchase.notes]] as [string, string][]) : []),
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Materials" description={purchase.status === "DRAFT" ? "Every line becomes a batch when the purchase is posted." : "Every line is one batch. Open a batch to see where it was used."} />
          <Table>
            <THead><tr><Th>Material</Th><Th>Batch</Th><Th>Expiry date</Th><Th numeric>Quantity</Th><Th numeric>Added to stock</Th><Th numeric>Rate</Th><Th numeric>Amount</Th></tr></THead>
            <TBody>
              {purchase.items.map((item) => (
                <tr key={item.id}>
                  <Td><TextLink href={`/owner/inventory/raw-materials/${item.rawMaterialId}`}>{item.rawMaterial.materialName}</TextLink></Td>
                  <Td className="whitespace-nowrap">{item.batch ? <TextLink href={`/owner/inventory/batches/${item.batch.id}`}>{item.batch.batchNumber}</TextLink> : "–"}{item.batch?.supplierBatchNumber ?? item.supplierBatchNumber ? <p className="text-soft">Supplier: {item.batch?.supplierBatchNumber ?? item.supplierBatchNumber}</p> : null}</Td>
                  <Td className="whitespace-nowrap">{formatDate(item.batch ? item.batch.expiryDate : item.expiryDate)}</Td>
                  <Td numeric>{formatNumber(item.quantity)} {item.unit.code}</Td>
                  <Td numeric>{formatQuantity(item.quantityBase, item.rawMaterial.baseUnit.code)}</Td>
                  <Td numeric>{item.unitPrice ? `${formatMoney(item.unitPrice)} / ${item.unit.code}` : "–"}</Td>
                  <Td numeric>{formatMoney(item.totalPrice)}</Td>
                </tr>
              ))}
            </TBody>
            <TFoot><tr><Td colSpan={6}>Total</Td><Td numeric>{formatMoney(purchase.totalAmount)}</Td></tr></TFoot>
          </Table>
        </Card>
      </div>
    </>
  );
}
