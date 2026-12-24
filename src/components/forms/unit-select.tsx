"use client";
import { Select } from "@/components/ui/field";
import type { UnitOption } from "@/modules/units/options";

export function UnitSelect({ units, dimension, ...props }: React.ComponentProps<"select"> & { units: UnitOption[]; dimension?: string }) {
  return (
    <Select {...props}>
      {units.filter((unit) => !dimension || unit.dimension === dimension).map((unit) => (
        <option key={unit.id} value={unit.id}>{unit.code}</option>
      ))}
    </Select>
  );
}
