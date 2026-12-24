import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll } from "vitest";
import { TEMPLATE, adminUrl, urlFor } from "./urls";

process.env.BASE_DATABASE_URL ??= process.env.DATABASE_URL;
const name = `foods_test_${randomBytes(5).toString("hex")}`;

const admin = new pg.Client({ connectionString: adminUrl() });
await admin.connect();
await admin.query(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE}`);
process.env.DATABASE_URL = urlFor(name);

afterAll(async () => {
  const { db } = await import("@/lib/db");
  await db.$disconnect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
});
