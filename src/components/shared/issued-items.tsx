import type { DecimalLike } from "@/domain/decimal";
import { formatQuantity } from "@/lib/format";

interface Issue {
  items: { id: string; rawMaterialId: string; issuedQuantityBase: DecimalLike; rawMaterial: { materialName: string; baseUnit: { code: string } } }[];
  movements: { rawMaterialId: string; quantityBase: DecimalLike; batch: { id: string; batchNumber: string } }[];
}

/** What left the store with this issue, and from which batches. */
export function IssuedItems({ issue }: { issue: Issue }) {
  return (
    <ul className="space-y-0.5">
      {issue.items.map((item) => {
        const unit = item.rawMaterial.baseUnit.code;
        const batches = issue.movements.filter((m) => m.rawMaterialId === item.rawMaterialId);
        return (
          <li key={item.id}>
            {item.rawMaterial.materialName} {formatQuantity(item.issuedQuantityBase, unit)}
            {batches.length > 0 ? <span className="text-soft"> ({batches.map((m) => (batches.length > 1 ? `${m.batch.batchNumber}: ${formatQuantity(m.quantityBase, unit)}` : m.batch.batchNumber)).join(", ")})</span> : null}
          </li>
        );
      })}
    </ul>
  );
}
