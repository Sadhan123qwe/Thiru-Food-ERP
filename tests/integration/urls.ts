import "dotenv/config";

/** Test databases sit beside the configured one and always contain "_test". */
export const TEMPLATE = "foods_test_template";

export function urlFor(database: string): string {
  const base = process.env.TEST_DATABASE_SERVER ?? process.env.BASE_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!base) throw new Error("Set DATABASE_URL (run `npm run setup`) before running integration tests.");
  const url = new URL(base);
  url.pathname = `/${database}`;
  return url.toString();
}

export const adminUrl = () => urlFor("postgres");
