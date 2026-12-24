import { listUnits } from "./service";

/** Plain unit data for forms in the browser. */
export interface UnitOption {
  id: string;
  code: string;
  name: string;
  dimension: "MASS" | "VOLUME" | "COUNT";
  factor: string;
}

export async function unitOptions(): Promise<UnitOption[]> {
  const units = await listUnits({ activeOnly: true });
  return units.map((u) => ({ id: u.id, code: u.code, name: u.name, dimension: u.dimension, factor: u.conversionFactorToBase.toString() }));
}
