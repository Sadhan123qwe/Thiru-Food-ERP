/** Recreates the test database, then serves the production build on it. */
import { execSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { adminUrl, urlFor } from "../integration/urls";
import { E2E_DATABASE, E2E_PORT, E2E_URL, OWNER } from "./settings";

const root = path.resolve(import.meta.dirname, "../..");
if (!existsSync(path.join(root, ".next/BUILD_ID"))) throw new Error("Run `npm run build` before the browser tests.");

const admin = new pg.Client({ connectionString: adminUrl() });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${E2E_DATABASE} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${E2E_DATABASE}`);
await admin.end();

const env = {
  ...process.env, DATABASE_URL: urlFor(E2E_DATABASE), APP_URL: E2E_URL, COOKIE_SECURE: "false",
  OWNER_NAME: "Thiru", OWNER_USERNAME: OWNER.username, OWNER_PASSWORD: OWNER.password,
};
for (const command of ["npx prisma migrate deploy", "npx tsx prisma/seed.ts", "npx tsx scripts/setup-owner.ts"]) execSync(command, { cwd: root, env, stdio: "pipe" });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(E2E_PORT), "-H", "127.0.0.1"], { cwd: root, env, stdio: "inherit" });
server.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.kill());
