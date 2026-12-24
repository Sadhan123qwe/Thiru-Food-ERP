import { dec, type DecimalLike } from "@/domain/decimal";

const grouped = (value: DecimalLike, digits: number) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits }).format(dec(value).toNumber());

const LARGE_UNIT: Record<string, string> = { g: "kg", ml: "L" };

/** Shows a base quantity the way people say it: 850 g, 4 kg, 1.5 L, 12 pc. Display only. */
export function formatQuantity(base: DecimalLike, baseUnitCode: string): string {
  const value = dec(base);
  const large = LARGE_UNIT[baseUnitCode];
  if (large && value.abs().greaterThanOrEqualTo(1000)) return `${grouped(value.div(1000), 4)} ${large}`;
  return `${grouped(value, 4)} ${baseUnitCode}`;
}

export const formatNumber = (value: DecimalLike) => grouped(value, 4);

export function formatMoney(value: DecimalLike | null | undefined): string {
  if (value === null || value === undefined) return "–";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(dec(value).toNumber());
}

export const packets = (count: number) => `${count.toLocaleString("en-IN")} ${count === 1 ? "packet" : "packets"}`;
