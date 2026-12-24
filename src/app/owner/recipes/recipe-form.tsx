"use client";
import { Decimal } from "decimal.js";
import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { FormError, SubmitButton } from "@/components/forms/form";
import { UnitSelect } from "@/components/forms/unit-select";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FieldErrors, Input, NumberInput, Select, Textarea } from "@/components/ui/field";
import { formatQuantity } from "@/lib/format";
import { api } from "@/lib/http/client";
import type { UnitOption } from "@/modules/units/options";

export interface IngredientOption { id: string; materialName: string; baseUnit: { id: string; dimension: UnitOption["dimension"] } }
interface Line { key: number; rawMaterialId: string; quantityPerPacket: string; unitId: string; preparationNotes: string }
export interface RecipeValues {
  preparationInstructions: string; mixingInstructions: string; packagingInstructions: string; yieldPerPacket: string; yieldUnitId: string; ingredients: Omit<Line, "key">[];
}

export function RecipeForm({ productId, packet, materials, units, recipeId, initial }: {
  productId: string; packet: { size: string; unitId: string }; materials: IngredientOption[]; units: UnitOption[]; recipeId?: string; initial?: RecipeValues;
}) {
  const empty = (key: number): Line => ({ key, rawMaterialId: "", quantityPerPacket: "", unitId: "", preparationNotes: "" });
  const [lines, setLines] = useState<Line[]>(() => (initial?.ingredients.length ? initial.ingredients.map((i, key) => ({ key, ...i })) : [empty(0)]));
  const [nextKey, setNextKey] = useState(lines.length);
  const { run, pending, errors, error } = useAction();
  const change = (key: number, values: Partial<Line>) => setLines((all) => all.map((line) => (line.key === key ? { ...line, ...values } : line)));

  // Total per packet for each kind of measurement, compared with the packet size.
  const totals = { MASS: new Decimal(0), VOLUME: new Decimal(0), COUNT: new Decimal(0) };
  for (const line of lines) {
    const unit = units.find((u) => u.id === line.unitId);
    if (unit && /^\d*\.?\d+$/.test(line.quantityPerPacket)) totals[unit.dimension] = totals[unit.dimension].plus(new Decimal(line.quantityPerPacket).times(unit.factor));
  }
  const packetUnit = units.find((u) => u.id === packet.unitId);
  const packetBase = packetUnit ? new Decimal(packet.size).times(packetUnit.factor) : null;
  const comparable = packetUnit && packetUnit.dimension !== "COUNT" ? totals[packetUnit.dimension] : null;
  const mismatch = Boolean(comparable && packetBase && comparable.greaterThan(0) && !comparable.equals(packetBase));
  const base = { MASS: "g", VOLUME: "ml", COUNT: "pc" } as const;

  return (
    <FieldErrors value={errors}>
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          const activate = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "activate";
          const values = Object.fromEntries(new FormData(event.currentTarget));
          const body = {
            preparationInstructions: values.preparationInstructions, mixingInstructions: values.mixingInstructions, packagingInstructions: values.packagingInstructions,
            yieldPerPacket: values.yieldPerPacket, yieldUnitId: values.yieldUnitId, activate,
            ingredients: lines.filter((l) => l.rawMaterialId || l.quantityPerPacket).map(({ rawMaterialId, quantityPerPacket, unitId, preparationNotes }) => ({ rawMaterialId, quantityPerPacket, unitId, preparationNotes })),
          };
          void run(
            () => (recipeId ? api<{ id: string }>(`/api/recipes/${recipeId}`, "PATCH", body) : api<{ id: string }>(`/api/products/${productId}/recipes`, "POST", body)),
            { success: activate ? "Recipe activated. New plans will use it." : "Draft saved", redirect: (saved) => `/owner/recipes/${saved.id}` },
          );
        }}
      >
        <Card>
          <CardHeader title="Ingredients for one packet" />
          <CardBody className="space-y-4">
            {lines.map((line, index) => {
              const material = materials.find((m) => m.id === line.rawMaterialId);
              return (
                <div key={line.key} className="grid grid-cols-[1fr_1fr_2.5rem] items-start gap-3 border-b pb-4 last:border-0 lg:grid-cols-[minmax(0,1.3fr)_7rem_6rem_minmax(0,1fr)_2.5rem] lg:border-0 lg:pb-0">
                  <Field name={`ingredients.${index}.rawMaterialId`} label="Ingredient" className="col-span-3 lg:col-span-1">
                    <Select value={line.rawMaterialId} onChange={(event) => {
                      const next = materials.find((m) => m.id === event.target.value);
                      const keep = units.find((u) => u.id === line.unitId)?.dimension === next?.baseUnit.dimension;
                      change(line.key, { rawMaterialId: event.target.value, unitId: keep ? line.unitId : next?.baseUnit.id ?? "" });
                    }}>
                      <option value="">Choose an ingredient</option>
                      {materials.map((m) => <option key={m.id} value={m.id} disabled={lines.some((l) => l.key !== line.key && l.rawMaterialId === m.id)}>{m.materialName}</option>)}
                    </Select>
                  </Field>
                  <Field name={`ingredients.${index}.quantityPerPacket`} label="Quantity"><NumberInput value={line.quantityPerPacket} onChange={(e) => change(line.key, { quantityPerPacket: e.target.value })} /></Field>
                  <Field name={`ingredients.${index}.unitId`} label="Unit"><UnitSelect units={units} dimension={material?.baseUnit.dimension ?? "NONE"} disabled={!material} value={line.unitId} onChange={(e) => change(line.key, { unitId: e.target.value })} /></Field>
                  <Field name={`ingredients.${index}.preparationNotes`} label="Note" className="col-span-2 row-start-3 lg:col-span-1 lg:row-start-auto"><Input value={line.preparationNotes} placeholder="For example roast first" onChange={(e) => change(line.key, { preparationNotes: e.target.value })} /></Field>
                  <Button variant="ghost" size="icon" className="mt-6.5" aria-label={`Remove ${material?.materialName ?? "ingredient"}`} onClick={() => setLines((all) => (all.length > 1 ? all.filter((l) => l.key !== line.key) : [empty(nextKey)]))}><Trash2 /></Button>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
              <Button variant="secondary" onClick={() => { setLines((all) => [...all, empty(nextKey)]); setNextKey(nextKey + 1); }}><Plus /> Add ingredient</Button>
              <div className="text-right">
                <p className="font-semibold tabular-nums">Total per packet: {(["MASS", "VOLUME", "COUNT"] as const).filter((d) => totals[d].greaterThan(0)).map((d) => formatQuantity(totals[d], base[d])).join(" + ") || "–"}</p>
                {mismatch && packetBase && packetUnit ? <p className="text-sm text-warn">The packet holds {formatQuantity(packetBase, base[packetUnit.dimension])}. Please check the quantities.</p> : null}
              </div>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Instructions" description="Employees see these next to the ingredient list." />
          <CardBody className="space-y-4">
            <Field name="preparationInstructions" label="Preparation"><Textarea defaultValue={initial?.preparationInstructions} /></Field>
            <Field name="mixingInstructions" label="Mixing"><Textarea defaultValue={initial?.mixingInstructions} /></Field>
            <Field name="packagingInstructions" label="Packing"><Textarea defaultValue={initial?.packagingInstructions} /></Field>
            <div className="grid max-w-sm grid-cols-[1fr_6rem] gap-3">
              <Field name="yieldPerPacket" label="Expected yield per packet" hint="Optional, if it differs from the total."><NumberInput defaultValue={initial?.yieldPerPacket} /></Field>
              <Field name="yieldUnitId" label="Unit"><UnitSelect units={units} defaultValue={initial?.yieldUnitId || packet.unitId} /></Field>
            </div>
          </CardBody>
        </Card>
        <FormError error={error} />
        <div className="flex flex-wrap justify-end gap-2">
          <SubmitButton pending={pending} variant="secondary" value="draft">Save as draft</SubmitButton>
          <SubmitButton pending={pending} value="activate">Save and activate</SubmitButton>
        </div>
      </form>
    </FieldErrors>
  );
}
