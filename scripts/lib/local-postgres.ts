import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";

/** Runs a private PostgreSQL from node_modules, for computers without Docker or an installation. */
export const ROOT = path.resolve(import.meta.dirname, "../..");
export const HOME = path.join(ROOT, ".postgres");
export const DATA = path.join(HOME, "data");
export const PORT = Number(process.env.LOCAL_DB_PORT ?? 54329);
export const USER = "foods";

const PACKAGES: Record<string, string> = {
  "win32-x64": "@embedded-postgres/windows-x64",
  "darwin-arm64": "@embedded-postgres/darwin-arm64",
  "darwin-x64": "@embedded-postgres/darwin-x64",
  "linux-x64": "@embedded-postgres/linux-x64",
  "linux-arm64": "@embedded-postgres/linux-arm64",
};

async function binaries(): Promise<{ pg_ctl: string; initdb: string }> {
  const name = PACKAGES[`${process.platform}-${process.arch}`];
  if (!name) throw new Error(`No local PostgreSQL for ${process.platform}-${process.arch}. Install PostgreSQL and set DATABASE_URL.`);
  return import(name);
}

function run(file: string, args: string[], inherit = false) {
  // stdio must not be piped for "start": the server would keep the pipe open.
  const result = spawnSync(file, args, { stdio: inherit ? "ignore" : "pipe", encoding: "utf8", windowsHide: true });
  if (result.error) throw result.error;
  return { ok: result.status === 0, output: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() };
}

export async function isRunning(): Promise<boolean> {
  if (!existsSync(path.join(DATA, "PG_VERSION"))) return false;
  const { pg_ctl } = await binaries();
  return run(pg_ctl, ["status", "-D", DATA]).ok;
}

/** Creates the cluster on first use, protected by the given password. */
export async function initialise(password: string): Promise<void> {
  if (existsSync(path.join(DATA, "PG_VERSION"))) return;
  const { initdb } = await binaries();
  mkdirSync(HOME, { recursive: true });
  const passwordFile = path.join(HOME, "init-password");
  writeFileSync(passwordFile, password, { mode: 0o600 });
  try {
    const result = run(initdb, [
      "-D", DATA, "-U", USER, `--pwfile=${passwordFile}`, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C",
    ]);
    if (!result.ok) throw new Error(`Could not create the local database:\n${result.output}`);
  } finally {
    rmSync(passwordFile, { force: true });
  }
}

export async function start(): Promise<void> {
  if (await isRunning()) return;
  const { pg_ctl } = await binaries();
  const log = path.join(HOME, "server.log");
  const result = run(
    pg_ctl,
    ["start", "-w", "-D", DATA, "-l", log, "-o", `-p ${PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=`],
    true,
  );
  if (!result.ok) {
    const tail = existsSync(log) ? readFileSync(log, "utf8").split("\n").slice(-15).join("\n") : "";
    throw new Error(`The local database did not start.\n${tail}`);
  }
}

export async function stop(): Promise<void> {
  if (!(await isRunning())) return;
  const { pg_ctl } = await binaries();
  const result = run(pg_ctl, ["stop", "-w", "-m", "fast", "-D", DATA]);
  if (!result.ok) throw new Error(`The local database did not stop:\n${result.output}`);
}

/** Creates the database named in the URL if the server does not have it yet. */
export async function ensureDatabase(databaseUrl: string): Promise<void> {
  const url = new URL(databaseUrl);
  const name = decodeURIComponent(url.pathname.slice(1));
  url.pathname = "/postgres";
  url.search = "";
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (found.rowCount === 0) await client.query(`CREATE DATABASE ${client.escapeIdentifier(name)}`);
  } finally {
    await client.end();
  }
}

/** True when the URL points at the bundled server rather than an external one. */
export function isLocalUrl(databaseUrl: string): boolean {
  const url = new URL(databaseUrl);
  return ["localhost", "127.0.0.1"].includes(url.hostname) && Number(url.port) === PORT;
}
