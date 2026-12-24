import { Badge } from "@/components/ui/badge";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { formatQuantity } from "@/lib/format";

type Amount = string | { toString(): string };
export interface RequirementRow {
  rawMaterialId: string;
  materialName: string;
  unitCode: string;
  required: Amount;
  issued: Amount;
  available: Amount;
  shortage: Amount;
  neededElsewhere: Amount;
  byOrder: { orderId: string; label: string; required: Amount }[];
}
const positive = (amount: Amount) => Number(amount.toString()) > 0;

/** Combined need per material, with each product's share underneath. */
export function RequirementsTable({ rows, showIssued }: { rows: RequirementRow[]; showIssued?: boolean }) {
  return (
    <Table>
      <THead>
        <tr><Th>Material</Th><Th numeric>Total required</Th>{showIssued ? <Th numeric>Already issued</Th> : null}<Th numeric>In store</Th><Th numeric>Shortage</Th><Th>Status</Th></tr>
      </THead>
      <TBody>
        {rows.map((row) => (
          <tr key={row.rawMaterialId}>
            <Td>
              <p className="font-medium">{row.materialName}</p>
              <p className="text-soft">{row.byOrder.map((o) => `${o.label}: ${formatQuantity(o.required, row.unitCode)}`).join(" · ")}</p>
              {positive(row.neededElsewhere) ? <p className="text-warn">Other open plans still need {formatQuantity(row.neededElsewhere, row.unitCode)}</p> : null}
            </Td>
            <Td numeric className="font-medium">{formatQuantity(row.required, row.unitCode)}</Td>
            {showIssued ? <Td numeric>{formatQuantity(row.issued, row.unitCode)}</Td> : null}
            <Td numeric>{formatQuantity(row.available, row.unitCode)}</Td>
            <Td numeric className={positive(row.shortage) ? "font-semibold text-bad" : ""}>{positive(row.shortage) ? formatQuantity(row.shortage, row.unitCode) : "–"}</Td>
            <Td>{positive(row.shortage) ? <Badge tone="bad">Short</Badge> : <Badge tone="ok">Enough</Badge>}</Td>
          </tr>
        ))}
      </TBody>
    </Table>
  );
}
