import { Instructions } from "@/components/shared/instructions";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { formatDate } from "@/lib/dates";
import { formatQuantity } from "@/lib/format";

type Amount = { toString(): string };
export interface SheetMaterial { rawMaterialId: string; materialName: string; unitCode: string; preparationNotes: string | null; perPacket: Amount; required: Amount; issued: Amount; batches: { batchNumber: string; expiryDate: Date | null }[] }

/** On phones the amount per packet is shown under the name, so total and issued fit beside it. */
const wide = "hidden sm:table-cell print:table-cell";

/** Ingredients and instructions exactly as frozen on the order. */
export function ProductionSheet({ materials, recipe, notes }: {
  materials: SheetMaterial[];
  recipe: { versionNumber: number; preparationInstructions: string | null; mixingInstructions: string | null; packagingInstructions: string | null };
  notes: string | null;
}) {
  return (
    <>
      <Card>
        <CardHeader title="Ingredients" description={`Recipe version ${recipe.versionNumber}`} />
        <Table className="text-base sm:text-sm">
          <THead><tr><Th>Ingredient</Th><Th numeric className={wide}>Per packet</Th><Th numeric>Total</Th><Th numeric>Issued</Th></tr></THead>
          <TBody>
            {materials.map((m) => (
              <tr key={m.rawMaterialId}>
                <Td><p className="font-medium">{m.materialName}</p><p className="text-sm text-soft sm:hidden print:hidden">{formatQuantity(m.perPacket, m.unitCode)} per packet</p>{m.preparationNotes ? <p className="text-sm text-soft">{m.preparationNotes}</p> : null}{m.batches.map((b) => <p key={b.batchNumber} className="text-sm text-soft">Batch {b.batchNumber}{b.expiryDate ? `, use before ${formatDate(b.expiryDate)}` : ""}</p>)}</Td>
                <Td numeric className={wide}>{formatQuantity(m.perPacket, m.unitCode)}</Td><Td numeric className="font-semibold">{formatQuantity(m.required, m.unitCode)}</Td>
                <Td numeric className={Number(m.issued.toString()) < Number(m.required.toString()) ? "text-warn" : "text-ok"}>{formatQuantity(m.issued, m.unitCode)}</Td>
              </tr>
            ))}
          </TBody>
        </Table>
      </Card>
      {notes || recipe.preparationInstructions || recipe.mixingInstructions || recipe.packagingInstructions ? (
        <Card>
          <CardHeader title="Instructions" />
          <CardBody><Instructions items={[["Notes for this order", notes], ["Preparation", recipe.preparationInstructions], ["Mixing", recipe.mixingInstructions], ["Packing", recipe.packagingInstructions]]} /></CardBody>
        </Card>
      ) : null}
    </>
  );
}
