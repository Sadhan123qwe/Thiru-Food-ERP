import { Decimal } from "decimal.js";
import { ZERO, dec, roundQuantity, type DecimalLike } from "./decimal";
import { invalid } from "./errors";

export interface PacketTotals {
  target: number;
  good: number;
  rejected: number;
}

/** Remaining = target − good − rejected, never below zero. */
export function remainingPackets({ target, good, rejected }: PacketTotals): number {
  return Math.max(0, target - good - rejected);
}

/** Checks one more report against the target plus any authorised overproduction. */
export function assertWithinTarget(
  totals: PacketTotals,
  added: { good: number; rejected: number },
  overproductionAllowance = 0,
): void {
  const limit = totals.target + overproductionAllowance;
  const after = totals.good + totals.rejected + added.good + added.rejected;
  if (after > limit) {
    const left = Math.max(0, limit - totals.good - totals.rejected);
    throw invalid(
      "EXCEEDS_TARGET",
      `Only ${left} more packet${left === 1 ? "" : "s"} can be reported for this order. Ask the owner to authorise extra packets if more were made.`,
      { remaining: left },
    );
  }
}

export interface MaterialUsage {
  issued: DecimalLike;
  consumed: DecimalLike;
  returned: DecimalLike;
  wasted: DecimalLike;
}

/** Held in production = issued − consumed − returned − wasted. */
export function heldInProduction(usage: MaterialUsage): Decimal {
  return dec(usage.issued).minus(dec(usage.consumed)).minus(dec(usage.returned)).minus(dec(usage.wasted));
}

/** True when issued = consumed + returned + wasted + held. */
export function isReconciled(usage: MaterialUsage, held: DecimalLike): boolean {
  return heldInProduction(usage).equals(dec(held));
}

export function assertUsageWithinHeld(
  materialName: string,
  held: DecimalLike,
  usage: Omit<MaterialUsage, "issued">,
): void {
  const parts = [dec(usage.consumed), dec(usage.returned), dec(usage.wasted)];
  if (parts.some((part) => part.lessThan(ZERO))) {
    throw invalid("NEGATIVE_QUANTITY", `${materialName}: quantities cannot be negative.`);
  }
  const used = parts.reduce((a, b) => a.plus(b), ZERO);
  if (used.greaterThan(dec(held))) {
    throw invalid(
      "EXCEEDS_ISSUED_MATERIAL",
      `${materialName}: used, returned and wasted add up to ${used.toString()}, but only ${dec(held).toString()} is held for this order.`,
      { material: materialName, held: dec(held).toString(), entered: used.toString() },
    );
  }
}

/**
 * What to do with material that is left when an order ends: count it as used as far as the
 * recipe explains it for the packets made, and return the rest. The owner can change it.
 */
export function suggestLeftover(material: { held: DecimalLike; consumed: DecimalLike; perPacket: DecimalLike }, packetsMade: number) {
  const unexplained = Decimal.max(ZERO, dec(material.perPacket).times(packetsMade).minus(dec(material.consumed)));
  const consumed = Decimal.min(dec(material.held), roundQuantity(unexplained));
  return { consumed, returned: dec(material.held).minus(consumed) };
}

/** Finished stock = opening + receipts + adjustments in − handovers − adjustments out. */
export function finishedStock(parts: {
  opening: number;
  receipts: number;
  adjustmentsIn: number;
  handovers: number;
  adjustmentsOut: number;
}): number {
  return parts.opening + parts.receipts + parts.adjustmentsIn - parts.handovers - parts.adjustmentsOut;
}
