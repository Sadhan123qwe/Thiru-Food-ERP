/**
 * First-time setup on a new computer: .env, local database, tables, units, owner.
 * Safe to run again; it never overwrites existing data or configuration.
 */
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { ROOT, ensureDatabase, initialise, isLocalUrl, start } from "./lib/local-postgres";

const envFile = path.join(ROOT, ".env");
if (!existsSync(envFile)) {
  const password = randomBytes(18).toString("base64url");
  writeFileSync(envFile, readFileSync(path.join(ROOT, ".env.example"), "utf8").replace("change-me", password), { mode: 0o600 });
  console.log("✓ Created .env with a random database password");
}
config({ path: envFile, quiet: true });

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is missing in .env");

if (isLocalUrl(databaseUrl)) {
  await initialise(decodeURIComponent(new URL(databaseUrl).password));
  await start();
  await ensureDatabase(databaseUrl);
  console.log("✓ Local database is running");
}

function step(label: string, command: string) {
  const result = spawnSync(command, { cwd: ROOT, stdio: ["inherit", "pipe", "pipe"], shell: true, encoding: "utf8" });
  if (result.status !== 0) {
    console.error(`${result.stdout}\n${result.stderr}`);
    throw new Error(`${label} failed.`);
  }
  console.log(`✓ ${label}`);
}
step("Database client generated", "npx prisma generate");
step("Tables created", "npx prisma migrate deploy");
step("Measurement units added", "npx tsx prisma/seed.ts");

if (process.argv.includes("--no-owner")) {
  console.log("\nNext: npm run setup:owner");
} else {
  const owner = spawnSync("npx tsx scripts/setup-owner.ts", { cwd: ROOT, stdio: "inherit", shell: true });
  if (owner.status !== 0) process.exit(owner.status ?? 1);
  console.log("\nReady. Start the app with: npm run dev");
}
