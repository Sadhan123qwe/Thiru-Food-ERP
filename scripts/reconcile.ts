/** Recomputes every balance from the ledgers and reports differences. Changes nothing. */
import "dotenv/config";
import { db } from "@/lib/db";
import { findDiscrepancies } from "@/services/reconciliation.service";

const problems = await findDiscrepancies(db);
if (problems.length === 0) {
  console.log("✓ All stock balances match their ledgers.");
} else {
  console.error(`✗ ${problems.length} balance(s) do not match their ledger:`);
  console.table(problems);
  process.exitCode = 1;
}
await db.$disconnect();
