import { z } from "zod";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { db, inTransaction } from "@/lib/db";
import { optionalText, requiredText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";

export const settingsInput = z.object({
  businessName: requiredText("Business name", 120),
  address: optionalText(300),
  phone: optionalText(30),
});

/** Shown in the header and on printouts for every user. */
export async function getSettings() {
  return (await db.appSetting.findUnique({ where: { id: 1 } })) ?? { businessName: "Food Mix Manufacturing", address: null, phone: null };
}

export async function updateSettings(actor: Actor, input: z.output<typeof settingsInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const before = await tx.appSetting.findUnique({ where: { id: 1 } });
    const settings = await tx.appSetting.upsert({ where: { id: 1 }, create: { id: 1, ...input }, update: input });
    await writeAudit(tx, actor, "SETTINGS_UPDATED", "AppSetting", "1", { old: before, new: input });
    return settings;
  });
}
