import { execSync } from "node:child_process";
import pg from "pg";
import { seed } from "../../prisma/seed";
import { TEMPLATE, adminUrl, urlFor } from "./urls";

/** Builds one migrated and seeded template; every test file clones it. */
export default async function setup() {
  const admin = new pg.Client({ connectionString: adminUrl() });
  await admin.connect().catch(() => {
    throw new Error("PostgreSQL is not reachable. Start it with `npm run db:start`.");
  });
  await admin.query(`DROP DATABASE IF EXISTS ${TEMPLATE} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEMPLATE}`);
  const url = urlFor(TEMPLATE);
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  await seed(url);

  return async () => {
    const leftovers = await admin.query<{ datname: string }>("SELECT datname FROM pg_database WHERE datname LIKE 'foods\\_test\\_%'");
    for (const { datname } of leftovers.rows) await admin.query(`DROP DATABASE IF EXISTS ${admin.escapeIdentifier(datname)} WITH (FORCE)`);
    await admin.end();
  };
}
