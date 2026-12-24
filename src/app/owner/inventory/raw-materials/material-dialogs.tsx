"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { FormDialog } from "@/components/forms/form";
import { UnitSelect } from "@/components/forms/unit-select";
import { Checkbox, Field, Input, NumberInput, Select, Textarea } from "@/components/ui/field";
import type { BatchOption } from "@/lib/batch-label";
import { api } from "@/lib/http/client";
import type { UnitOption } from "@/modules/units/options";

interface MaterialValues {
  id: string; materialCode: string; materialName: string; category: string | null; description: string | null; isActive: boolean;
  dimension: UnitOption["dimension"]; minimumStock: string; minimumStockUnitId: string; defaultPurchaseUnitId: string | null;
}

/** People buy in the larger unit, so it is preselected: kg, L or pc. */
const usual = (units: UnitOption[], dimension: string) =>
  units.find((u) => u.dimension === dimension && ["kg", "L", "pc"].includes(u.code))?.id ?? units.find((u) => u.dimension === dimension)?.id;

export function MaterialDialog({ units, material }: { units: UnitOption[]; material?: MaterialValues }) {
  const [dimension, setDimension] = useState<UnitOption["dimension"]>(material?.dimension ?? "MASS");
  return (
    <FormDialog
      trigger={material ? "Edit" : <><Plus /> Add material</>}
      triggerProps={{ variant: material ? "secondary" : "primary" }}
      title={material ? "Edit material" : "Add raw material"}
      submitLabel={material ? "Save changes" : "Add material"}
      success={material ? "Material saved" : "Material added"}
      onSubmit={(values) => {
        const body = { ...values, minimumStock: values.minimumStock || "0", isActive: material ? values.isActive === "on" : true };
        return material ? api(`/api/raw-materials/${material.id}`, "PATCH", body) : api("/api/raw-materials", "POST", body);
      }}
    >
      <Field name="materialName" label="Material name" required><Input defaultValue={material?.materialName} placeholder="For example Rice Flour" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="materialCode" label="Code" required={Boolean(material)} hint={material ? undefined : "Leave empty to number automatically."}><Input defaultValue={material?.materialCode} /></Field>
        <Field name="category" label="Category"><Input defaultValue={material?.category ?? ""} placeholder="For example Flour" /></Field>
        <Field name="dimension" label="Measured by" hint={material ? "Cannot be changed later." : "Cannot be changed after saving."}>
          <Select value={dimension} disabled={Boolean(material)} onChange={(event) => setDimension(event.target.value as UnitOption["dimension"])}>
            <option value="MASS">Weight (g, kg)</option><option value="VOLUME">Volume (ml, L)</option><option value="COUNT">Count (pieces)</option>
          </Select>
        </Field>
        <Field name="defaultPurchaseUnitId" label="Usually bought in">
          <UnitSelect key={dimension} units={units} dimension={dimension} defaultValue={material?.defaultPurchaseUnitId ?? usual(units, dimension)} />
        </Field>
      </div>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <Field name="minimumStock" label="Low-stock level" hint="You get an alert at or below this amount. 0 means no alert."><NumberInput defaultValue={material?.minimumStock ?? "0"} /></Field>
        <Field name="minimumStockUnitId" label="Unit"><UnitSelect key={dimension} units={units} dimension={dimension} defaultValue={material?.minimumStockUnitId ?? usual(units, dimension)} /></Field>
      </div>
      <Field name="description" label="Description"><Textarea rows={2} defaultValue={material?.description ?? ""} /></Field>
      {material ? <Checkbox name="isActive" defaultChecked={material.isActive} label="Active (offered in purchases and recipes)" /> : null}
    </FormDialog>
  );
}

const REASONS = [
  ["OPENING_STOCK", "Opening stock", "IN"], ["STOCK_COUNT", "Stock count difference", "BOTH"], ["DAMAGED", "Damaged", "OUT"], ["EXPIRED", "Expired", "OUT"], ["OTHER", "Other (describe below)", "BOTH"],
] as const;

export function AdjustDialog({ materialId, units, dimension, batches }: { materialId: string; units: UnitOption[]; dimension: UnitOption["dimension"]; batches: BatchOption[] }) {
  const [direction, setDirection] = useState("IN");
  const [batchId, setBatchId] = useState("");
  return (
    <FormDialog
      trigger="Adjust stock"
      title="Adjust stock"
      description="For opening stock, count differences and damage. Record deliveries as a purchase instead."
      submitLabel="Save adjustment"
      success="Stock adjusted"
      onSubmit={(values, { requestKey }) => api(`/api/raw-materials/${materialId}/adjustments`, "POST", { ...values, idempotencyKey: requestKey })}
    >
      <Field name="direction" label="What happened?">
        <Select value={direction} onChange={(event) => { setDirection(event.target.value); setBatchId(""); }}><option value="IN">Add to the store</option><option value="OUT">Remove from the store</option></Select>
      </Field>
      <div className="grid grid-cols-[1fr_6rem] gap-3">
        <Field name="quantity" label="Quantity" required><NumberInput /></Field>
        <Field name="unitId" label="Unit"><UnitSelect units={units} dimension={dimension} defaultValue={usual(units, dimension)} /></Field>
      </div>
      <Field name="batchId" label="Batch">
        <Select value={batchId} onChange={(event) => setBatchId(event.target.value)}>
          <option value="">{direction === "IN" ? "New batch" : "Automatic (expires first)"}</option>
          {batches.map((batch) => <option key={batch.id} value={batch.id}>{batch.label}</option>)}
        </Select>
      </Field>
      {direction === "IN" && !batchId ? <Field name="expiryDate" label="Expiry date" hint="The date on the packing. Leave empty if there is none."><Input type="date" /></Field> : null}
      <Field name="reason" label="Reason">
        <Select key={direction}>{REASONS.filter(([, , way]) => way === "BOTH" || way === direction).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>
      </Field>
      <Field name="notes" label="Notes"><Textarea rows={2} /></Field>
    </FormDialog>
  );
}
