import { Decimal } from "decimal.js";
import { ZERO, dec, roundQuantity, type DecimalLike } from "./decimal";

/** Total required = quantity per packet × target packets. */
export function requiredQuantity(perPacketBase: DecimalLike, targetPackets: number): Decimal {
  return roundQuantity(dec(perPacketBase).times(targetPackets));
}

/** Shortage = max(0, required − available). */
export function shortage(required: DecimalLike, available: DecimalLike): Decimal {
  return Decimal.max(ZERO, dec(required).minus(dec(available)));
}

export interface OrderRequirement {
  orderId: string;
  label: string;
  rawMaterialId: string;
  materialName: string;
  unitCode: string;
  requiredBase: DecimalLike;
  issuedBase?: DecimalLike;
}

export interface MaterialRequirement {
  rawMaterialId: string;
  materialName: string;
  unitCode: string;
  required: Decimal;
  issued: Decimal;
  /** Still to be issued. Over-issue on one order never offsets another order. */
  outstanding: Decimal;
  available: Decimal;
  shortage: Decimal;
  byOrder: { orderId: string; label: string; required: Decimal }[];
}

/** Combines the ingredient needs of several orders and compares them with store stock. */
export function aggregateRequirements(
  rows: OrderRequirement[],
  availableByMaterial: ReadonlyMap<string, DecimalLike>,
): MaterialRequirement[] {
  const byMaterial = new Map<string, MaterialRequirement>();
  for (const row of rows) {
    let entry = byMaterial.get(row.rawMaterialId);
    if (!entry) {
      entry = {
        rawMaterialId: row.rawMaterialId,
        materialName: row.materialName,
        unitCode: row.unitCode,
        required: ZERO,
        issued: ZERO,
        outstanding: ZERO,
        available: dec(availableByMaterial.get(row.rawMaterialId) ?? 0),
        shortage: ZERO,
        byOrder: [],
      };
      byMaterial.set(row.rawMaterialId, entry);
    }
    const required = dec(row.requiredBase);
    const issued = dec(row.issuedBase ?? 0);
    entry.required = entry.required.plus(required);
    entry.issued = entry.issued.plus(issued);
    entry.outstanding = entry.outstanding.plus(shortage(required, issued));
    entry.byOrder.push({ orderId: row.orderId, label: row.label, required });
  }
  for (const entry of byMaterial.values()) {
    entry.shortage = shortage(entry.outstanding, entry.available);
  }
  return [...byMaterial.values()].sort((a, b) => a.materialName.localeCompare(b.materialName));
}
