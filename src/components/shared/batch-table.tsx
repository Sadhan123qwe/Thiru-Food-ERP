import { TextLink } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { formatDate } from "@/lib/dates";
import { formatMoney, formatQuantity } from "@/lib/format";
import type { listBatches } from "@/modules/material-batches/service";

type Row = Awaited<ReturnType<typeof listBatches>>["rows"][number];

export function BatchTable({ rows, showMaterial = true }: { rows: Row[]; showMaterial?: boolean }) {
  return (
    <Table>
      <THead><tr><Th>Batch</Th>{showMaterial ? <Th>Material</Th> : null}<Th>From</Th><Th>Expiry date</Th><Th numeric>Received</Th><Th numeric>Price</Th><Th numeric>In store</Th><Th numeric>In production</Th></tr></THead>
      <TBody>
        {rows.map((batch) => {
          const unit = batch.rawMaterial.baseUnit.code;
          const purchase = batch.purchaseItem?.purchase;
          return (
            <tr key={batch.id}>
              <Td className="whitespace-nowrap"><TextLink href={`/owner/inventory/batches/${batch.id}`}>{batch.batchNumber}</TextLink>{batch.supplierBatchNumber ? <p className="text-soft">Supplier: {batch.supplierBatchNumber}</p> : null}</Td>
              {showMaterial ? <Td>{batch.rawMaterial.materialName}</Td> : null}
              <Td>{purchase ? <><TextLink href={`/owner/purchases/${purchase.id}`}>{purchase.purchaseNumber}</TextLink><p className="text-soft">{purchase.supplier.supplierName}, {formatDate(batch.receivedDate)}</p></> : <>{batch.notes ?? "Added to stock"}<p className="text-soft">{formatDate(batch.receivedDate)}</p></>}</Td>
              <Td className="whitespace-nowrap">{batch.expiryDate ? <><p>{formatDate(batch.expiryDate)}</p>{batch.state === "OK" || batch.inStore.isZero() ? null : <StatusBadge status={batch.state} />}</> : <span className="text-soft">Not entered</span>}</Td>
              <Td numeric>{formatQuantity(batch.receivedQuantityBase, unit)}</Td>
              <Td numeric>{formatMoney(batch.totalPrice)}</Td>
              <Td numeric className="font-medium">{purchase?.status === "CANCELLED" ? <StatusBadge status="CANCELLED" /> : formatQuantity(batch.inStore, unit)}</Td>
              <Td numeric>{batch.inProduction.isZero() ? "–" : formatQuantity(batch.inProduction, unit)}</Td>
            </tr>
          );
        })}
      </TBody>
    </Table>
  );
}
