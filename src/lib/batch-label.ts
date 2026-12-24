import type { DecimalLike } from "@/domain/decimal";
import { formatDate } from "./dates";
import { formatQuantity } from "./format";

export interface BatchOption { id: string; label: string; expired: boolean }

/** A batch as one line in a list: number, what is there, and until when it may be used. */
export function batchOption(batch: { id: string; batchNumber: string; expiryDate: string | null; expired: boolean; quantity: DecimalLike }, unitCode: string): BatchOption {
  const expiry = batch.expiryDate ? `${batch.expired ? "expired" : "expires"} ${formatDate(batch.expiryDate)}` : "no expiry date";
  return { id: batch.id, expired: batch.expired, label: `${batch.batchNumber}: ${formatQuantity(batch.quantity, unitCode)}, ${expiry}` };
}
