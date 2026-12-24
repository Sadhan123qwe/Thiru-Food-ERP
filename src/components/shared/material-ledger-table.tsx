import { TextLink } from "@/components/shared/page";
import { movementLabel } from "@/components/ui/badge";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/dates";
import { formatQuantity } from "@/lib/format";
import type { materialLedger } from "@/modules/raw-materials/service";

type Row = Awaited<ReturnType<typeof materialLedger>>["rows"][number];

const place = (bucket: string | null) => (bucket === "STORE" ? "Store" : bucket === "PRODUCTION" ? "Production" : "–");

/** The sign shows the effect on the store. Moves inside production have none. */
function storeEffect(row: Row) {
  if (row.toBucket === "STORE") return { sign: "+", tone: "text-ok" };
  if (row.fromBucket === "STORE") return { sign: "−", tone: "text-bad" };
  return { sign: "", tone: "" };
}

export function MaterialLedgerTable({ rows, showMaterial = true, showBatch = true }: { rows: Row[]; showMaterial?: boolean; showBatch?: boolean }) {
  return (
    <Table>
      <THead><tr><Th>When</Th>{showMaterial ? <Th>Material</Th> : null}{showBatch ? <Th>Batch</Th> : null}<Th>Movement</Th><Th>From → to</Th><Th numeric>Quantity</Th><Th>Reference</Th><Th>By</Th></tr></THead>
      <TBody>
        {rows.map((row) => {
          const effect = storeEffect(row);
          return (
            <tr key={row.id}>
              <Td className="whitespace-nowrap">{formatDateTime(row.createdAt)}</Td>
              {showMaterial ? <Td><TextLink href={`/owner/inventory/raw-materials/${row.rawMaterial.id}`}>{row.rawMaterial.materialName}</TextLink></Td> : null}
              {showBatch ? <Td className="whitespace-nowrap"><TextLink href={`/owner/inventory/batches/${row.batch.id}`}>{row.batch.batchNumber}</TextLink></Td> : null}
              <Td><p>{movementLabel(row.movementType)}</p>{row.notes ? <p className="max-w-xs text-soft">{row.notes}</p> : null}</Td>
              <Td className="whitespace-nowrap text-soft">{place(row.fromBucket)} → {place(row.toBucket)}</Td>
              <Td numeric className={cn("font-medium", effect.tone)}>{effect.sign}{formatQuantity(row.quantityBase, row.rawMaterial.baseUnit.code)}</Td>
              <Td className="whitespace-nowrap">
                {row.purchase ? <TextLink href={`/owner/purchases/${row.purchase.id}`}>{row.purchase.purchaseNumber}</TextLink>
                  : row.productionOrder ? <TextLink href={`/owner/production/orders/${row.productionOrder.id}`}>{row.productionOrder.orderNumber}</TextLink>
                  : row.referenceNumber ?? "–"}
              </Td>
              <Td>{row.createdBy.name}</Td>
            </tr>
          );
        })}
      </TBody>
    </Table>
  );
}
