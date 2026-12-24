import { env } from "./env";

/** Calendar dates travel as "YYYY-MM-DD" and are stored in DATE columns (UTC midnight). */
export function parseDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function dateString(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** Today in the business's time zone, as "YYYY-MM-DD". */
export function today(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: env().BUSINESS_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(value: string, days: number): string {
  const date = parseDate(value);
  date.setUTCDate(date.getUTCDate() + days);
  return dateString(date);
}

function offsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: env().BUSINESS_TIMEZONE,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const local = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((local - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** Interprets "YYYY-MM-DDTHH:mm" as wall-clock time in the business's time zone. */
export function parseLocalDateTime(value: string): Date {
  const asUtc = new Date(`${value.slice(0, 16)}:00.000Z`);
  return new Date(asUtc.getTime() - offsetMinutes(asUtc) * 60_000);
}

/** Start (inclusive) and end (exclusive) instants of a business-day range. */
export function dayRange(from: string, to: string = from): { gte: Date; lt: Date } {
  return { gte: parseLocalDateTime(`${from}T00:00`), lt: parseLocalDateTime(`${addDays(to, 1)}T00:00`) };
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "–";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }).format(
    typeof value === "string" ? parseDate(value.slice(0, 10)) : value,
  );
}

export function formatDateTime(value: Date | null | undefined): string {
  if (!value) return "–";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: env().BUSINESS_TIMEZONE,
  }).format(value);
}

/** "HH:mm" in the business's time zone, for time inputs. */
export function localTime(value: Date | null | undefined): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: env().BUSINESS_TIMEZONE }).format(value);
}
