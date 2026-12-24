import { z } from "zod";
import type { MeasurementUnit } from "@/generated/prisma/client";
import { invalid, notFound } from "@/domain/errors";
import { requireOwner, type Actor } from "@/lib/auth/actor";
import { db, inTransaction, type Db } from "@/lib/db";
import { positiveQuantity, requiredText } from "@/lib/validation";
import { writeAudit } from "@/modules/audit/service";

export const unitInput = z.object({
  name: requiredText("Name", 60),
  code: requiredText("Short name", 12),
  dimension: z.enum(["MASS", "VOLUME", "COUNT"]),
  conversionFactorToBase: positiveQuantity,
});
export const unitStatusInput = z.object({ isActive: z.boolean() });

/** Units are harmless reference data, so any signed-in user may read them. */
export async function listUnits(options: { activeOnly?: boolean } = {}) {
  return db.measurementUnit.findMany({
    where: options.activeOnly ? { isActive: true } : undefined,
    orderBy: [{ dimension: "asc" }, { conversionFactorToBase: "asc" }, { code: "asc" }],
  });
}

export async function unitMap(client: Db, ids: Iterable<string>): Promise<Map<string, MeasurementUnit>> {
  const wanted = [...new Set(ids)];
  const units = await client.measurementUnit.findMany({ where: { id: { in: wanted } } });
  if (units.length !== wanted.length) throw invalid("UNKNOWN_UNIT", "A selected unit does not exist.");
  return new Map(units.map((unit) => [unit.id, unit]));
}

/** The factor cannot be edited later: past documents were calculated with it. */
export async function createUnit(actor: Actor, input: z.output<typeof unitInput>) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const unit = await tx.measurementUnit.create({ data: input });
    await writeAudit(tx, actor, "UNIT_CREATED", "MeasurementUnit", unit.id, { new: input });
    return unit;
  });
}

export async function setUnitActive(actor: Actor, id: string, isActive: boolean) {
  requireOwner(actor);
  return inTransaction(async (tx) => {
    const unit = await tx.measurementUnit.findUnique({ where: { id } });
    if (!unit) throw notFound("This unit");
    if (!isActive && unit.conversionFactorToBase.equals(1)) {
      throw invalid("BASE_UNIT", "Base units (g, ml, pc) are always needed and cannot be switched off.");
    }
    await writeAudit(tx, actor, "UNIT_STATUS_CHANGED", "MeasurementUnit", id, { old: { isActive: unit.isActive }, new: { isActive } });
    return tx.measurementUnit.update({ where: { id }, data: { isActive } });
  });
}
