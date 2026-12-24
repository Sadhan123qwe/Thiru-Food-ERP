import { z } from "zod";

const MISSING = "DATABASE_URL is not set. Copy .env.example to .env or run `npm run setup`.";
const schema = z.object({
  DATABASE_URL: z.string({ error: MISSING }).min(1, MISSING),
  APP_URL: z.string().optional(),
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  BUSINESS_TIMEZONE: z.string().default("Asia/Kolkata"),
});

let cached: z.infer<typeof schema> | undefined;

/** Read lazily so that `next build` works without a database configured. */
export function env() {
  cached ??= schema.parse(process.env);
  return cached;
}
