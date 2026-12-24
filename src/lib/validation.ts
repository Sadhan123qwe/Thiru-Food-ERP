import { z } from "zod";

/** Decimal input stays a string end to end, so no float rounding can creep in. */
const decimalString = (scale: number, message: string) =>
  z
    .union([z.string(), z.number()], { error: message })
    .transform((value) => String(value).trim())
    .pipe(z.string().regex(new RegExp(`^\\d{1,10}(\\.\\d{1,${scale}})?$`), message));

export const nonNegativeQuantity = decimalString(4, "Enter a number of 0 or more, with up to 4 decimals.");
export const positiveQuantity = decimalString(4, "Enter a number above 0, with up to 4 decimals.").refine(
  (value) => Number(value) > 0,
  "Must be more than 0.",
);
export const money = decimalString(2, "Enter an amount of 0 or more, with up to 2 decimals.");

export const optionalMoney = z
  .union([z.literal(""), z.null(), money])
  .optional()
  .transform((value) => value || null);

const integer = (min: number, message: string) => z.coerce.number({ error: message }).int(message).min(min, message).max(1_000_000, "This number is too large.");
export const packetCount = integer(0, "Enter a whole number of 0 or more.");
export const positivePackets = integer(1, "Enter a whole number of 1 or more.");

export const id = z.uuid("Choose an option from the list.");
export const optionalId = z.union([z.literal(""), z.null(), id]).optional().transform((value) => value || null);

export const requiredText = (label: string, max = 200) =>
  z.string({ error: `${label} is required.` }).trim().min(1, `${label} is required.`).max(max, `${label} is too long.`);

/** Empty input becomes null. */
export const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .nullish()
    .transform((value) => value || null);

const isRealDate = (value: string) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};
export const dateOnly = z
  .string({ error: "Choose a date." })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date.")
  .refine(isRealDate, "This date does not exist.");
export const optionalDate = z.union([z.literal(""), z.null(), dateOnly]).optional().transform((value) => value || null);

export const optionalLocalDateTime = z
  .union([z.literal(""), z.null(), z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, "Enter a date and time.")])
  .optional()
  .transform((value) => value || null);

/** Generated once per form by the browser; repeated requests return the first result. */
export const idempotencyKey = z.uuid().optional();

export const reason = requiredText("A reason", 500);

export const pageQuery = {
  page: z.coerce.number().int().min(1).catch(1),
  pageSize: z.coerce.number().int().min(1).max(100).catch(20),
};

export const searchText = z.string().trim().max(100).optional().catch(undefined);
export const dateFilter = dateOnly.optional().catch(undefined);
export const idFilter = z.uuid().optional().catch(undefined);
export const enumFilter = <const T extends readonly [string, ...string[]]>(values: T) =>
  z.enum(values).optional().catch(undefined);
