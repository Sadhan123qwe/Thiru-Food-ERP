import { DomainError } from "./errors";
import { dec, roundQuantity, type DecimalLike } from "./decimal";
import type { Decimal } from "decimal.js";

export type Dimension = "MASS" | "VOLUME" | "COUNT";

export interface UnitLike {
  code: string;
  dimension: Dimension;
  conversionFactorToBase: DecimalLike;
}

export function assertSameDimension(a: UnitLike, b: UnitLike): void {
  if (a.dimension !== b.dimension) {
    throw new DomainError(
      "INCOMPATIBLE_UNITS",
      `Cannot convert between ${a.code} and ${b.code}. They measure different things.`,
    );
  }
}

/** Converts a quantity in `unit` to base units (g, ml, pc). */
export function toBase(quantity: DecimalLike, unit: UnitLike): Decimal {
  return roundQuantity(dec(quantity).times(dec(unit.conversionFactorToBase)));
}

export function fromBase(quantityBase: DecimalLike, unit: UnitLike): Decimal {
  return dec(quantityBase).div(dec(unit.conversionFactorToBase));
}

export function convert(quantity: DecimalLike, from: UnitLike, to: UnitLike): Decimal {
  assertSameDimension(from, to);
  return dec(quantity).times(dec(from.conversionFactorToBase)).div(dec(to.conversionFactorToBase));
}
