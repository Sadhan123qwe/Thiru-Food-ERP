import { Decimal } from "decimal.js";

/** Accepts decimal.js, Prisma.Decimal and plain numeric strings alike. */
export type DecimalLike = Decimal | string | number | { toString(): string };

export const ZERO = new Decimal(0);

/** Quantities are stored as NUMERIC(18,4). */
export const QUANTITY_SCALE = 4;

export function dec(value: DecimalLike): Decimal {
  return value instanceof Decimal ? value : new Decimal(value.toString());
}

export function sum(values: Iterable<DecimalLike>): Decimal {
  let total = ZERO;
  for (const value of values) total = total.plus(dec(value));
  return total;
}

export function roundQuantity(value: DecimalLike): Decimal {
  return dec(value).toDecimalPlaces(QUANTITY_SCALE, Decimal.ROUND_HALF_UP);
}

export function roundMoney(value: DecimalLike): Decimal {
  return dec(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}
