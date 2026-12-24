import type { Db } from "@/lib/db";
import { today } from "@/lib/dates";

export async function nextValue(client: Db, key: string): Promise<number> {
  const rows = await client.$queryRaw<{ last_value: number }[]>`
    INSERT INTO document_counters (key, last_value, updated_at) VALUES (${key}, 1, now())
    ON CONFLICT (key) DO UPDATE SET last_value = document_counters.last_value + 1, updated_at = now()
    RETURNING last_value`;
  return rows[0]!.last_value;
}

export type DocumentPrefix = "PUR" | "BAT" | "PLAN" | "ORD" | "ISS" | "REP" | "HO" | "ADJ";

/** For example PUR-2026-0001. Unique under concurrency; rolled-back numbers are reused. */
export async function nextDocumentNumber(client: Db, prefix: DocumentPrefix): Promise<string> {
  const year = today().slice(0, 4);
  return `${prefix}-${year}-${String(await nextValue(client, `${prefix}-${year}`)).padStart(4, "0")}`;
}

/** Master-data codes such as RM-001. Skips codes that were typed in by hand. */
export async function nextCode(
  client: Db,
  prefix: "EMP" | "RM" | "PRD",
  isTaken: (code: string) => Promise<boolean>,
): Promise<string> {
  for (;;) {
    const code = `${prefix}-${String(await nextValue(client, prefix)).padStart(3, "0")}`;
    if (!(await isTaken(code))) return code;
  }
}
