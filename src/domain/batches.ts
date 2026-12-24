import { Decimal } from "decimal.js";
import { ZERO, dec, type DecimalLike } from "./decimal";

/** Dates are "YYYY-MM-DD". A batch may still be used on its expiry date. */
export const isExpired = (expiryDate: string | null, today: string): boolean => expiryDate !== null && expiryDate < today;

/** How long before the expiry date the owner is told about it. */
export const EXPIRY_NOTICE_DAYS = 30;

export interface BatchQuantity {
  batchId: string;
  quantity: DecimalLike;
}

/** Takes from the batches in the given order until `needed` is covered; `missing` is what they cannot cover. */
export function takeFromBatches(batches: BatchQuantity[], needed: DecimalLike): { picks: { batchId: string; quantity: Decimal }[]; missing: Decimal } {
  let missing = dec(needed);
  const picks: { batchId: string; quantity: Decimal }[] = [];
  for (const batch of batches) {
    if (missing.isZero()) break;
    const quantity = Decimal.min(missing, dec(batch.quantity));
    if (!quantity.greaterThan(ZERO)) continue;
    picks.push({ batchId: batch.batchId, quantity });
    missing = missing.minus(quantity);
  }
  return { picks, missing };
}
