/**
 * Backup and restore of the bundled local database.
 *   npm run db:backup [-- <folder>]
 *   npm run db:restore -- <backup folder>
 * The database is stopped for a moment so that the copy is consistent.
 * Other PostgreSQL servers: use pg_dump and pg_restore, see README.md.
 */
import "dotenv/config";
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA, HOME, ROOT, isLocalUrl, isRunning, start, stop } from "./lib/local-postgres";

const [command, target] = process.argv.slice(2);
const stamp = () => new Date().toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "-");
const version = (folder: string) => readFileSync(path.join(folder, "PG_VERSION"), "utf8").trim();

async function whileStopped(work: () => void) {
  const running = await isRunning();
  if (running) await stop();
  try {
    work();
  } finally {
    if (running) await start();
  }
}

try {
  if (!isLocalUrl(process.env.DATABASE_URL ?? "postgresql://unset")) {
    throw new Error("DATABASE_URL is not the bundled database. Use pg_dump and pg_restore instead (see README.md).");
  }
  if (command === "backup") {
    if (!existsSync(path.join(DATA, "PG_VERSION"))) throw new Error("There is no local database yet. Run `npm run setup`.");
    const folder = path.join(path.resolve(target ?? path.join(ROOT, "backups")), `foods-${stamp()}`);
    await whileStopped(() => {
      mkdirSync(folder, { recursive: true });
      cpSync(DATA, path.join(folder, "data"), { recursive: true });
      // Written last: a folder without this file is an unfinished backup.
      writeFileSync(path.join(folder, "backup.json"), JSON.stringify({ createdAt: new Date().toISOString(), postgres: version(DATA) }, null, 2));
    });
    console.log(`✓ Backup saved in ${folder}`);
    console.log("  Keep a copy on another disk, together with your .env file (it holds the database password).");
  } else if (command === "restore") {
    if (!target) throw new Error("Name the backup folder: npm run db:restore -- backups/foods-<date>");
    const folder = path.resolve(target);
    const source = path.join(folder, "data");
    if (!existsSync(path.join(folder, "backup.json")) || !existsSync(path.join(source, "PG_VERSION"))) throw new Error(`${folder} is not a complete backup.`);
    if (existsSync(path.join(DATA, "PG_VERSION")) && version(source) !== version(DATA)) {
      throw new Error(`The backup is from PostgreSQL ${version(source)}, but this app uses ${version(DATA)}.`);
    }
    const previous = path.join(HOME, `data-before-restore-${stamp()}`);
    await whileStopped(() => {
      mkdirSync(HOME, { recursive: true });
      const incoming = path.join(HOME, `incoming-${stamp()}`);
      cpSync(source, incoming, { recursive: true });
      if (existsSync(DATA)) renameSync(DATA, previous);
      renameSync(incoming, DATA);
    });
    console.log(`✓ Restored ${folder}`);
    if (existsSync(previous)) console.log(`  The data from before is kept in ${previous}`);
  } else {
    throw new Error("Use `npm run db:backup` or `npm run db:restore -- <folder>`.");
  }
} catch (error) {
  console.error(`✗ ${(error as Error).message}`);
  process.exitCode = 1;
}
