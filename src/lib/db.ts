import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

export function createPrismaClient(connectionString: string) {
  // Prisma sends times in UTC but without an offset, so a server set to another zone would misread them.
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 10, options: "-c TimeZone=UTC" }) });
}

const globalStore = globalThis as unknown as { __prisma?: PrismaClient };

function client(): PrismaClient {
  globalStore.__prisma ??= createPrismaClient(env().DATABASE_URL);
  return globalStore.__prisma;
}

/** Connects on first use, so importing a service never needs a database. */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const real = client();
    const value = Reflect.get(real, property, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

export type Tx = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];
export type Db = PrismaClient | Tx;

const RETRYABLE = /40001|40P01|P2034|deadlock detected|could not serialize|write conflict/i;

/**
 * Runs `work` in one transaction. Deadlocks and serialisation failures roll back
 * completely, so they are safe to retry.
 */
export async function inTransaction<T>(work: (tx: Tx) => Promise<T>, attempts = 4): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(work, { maxWait: 10_000, timeout: 20_000 });
    } catch (error) {
      const text = `${(error as { code?: string }).code ?? ""} ${(error as Error).message ?? ""}`;
      if (attempt >= attempts || !RETRYABLE.test(text)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * attempt + Math.random() * 30));
    }
  }
}
