"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { FormDialog, FormError, SubmitButton } from "@/components/forms/form";
import { useAction } from "@/components/forms/use-action";
import { Field, FieldErrors, Input, NumberInput, Select } from "@/components/ui/field";
import { api } from "@/lib/http/client";

export function BusinessForm({ settings }: { settings: { businessName: string; address: string | null; phone: string | null } }) {
  const { run, pending, errors, error } = useAction();
  return (
    <FieldErrors value={errors}>
      <form className="space-y-4" onSubmit={(event) => {
        event.preventDefault();
        const body = Object.fromEntries(new FormData(event.currentTarget));
        void run(() => api("/api/settings", "PATCH", body), { success: "Settings saved" });
      }}>
        <Field name="businessName" label="Business name" required><Input defaultValue={settings.businessName} /></Field>
        <Field name="address" label="Address"><Input defaultValue={settings.address ?? ""} /></Field>
        <Field name="phone" label="Phone"><Input type="tel" defaultValue={settings.phone ?? ""} /></Field>
        <FormError error={error} />
        <SubmitButton pending={pending}>Save</SubmitButton>
      </form>
    </FieldErrors>
  );
}

export function UnitDialog() {
  const [dimension, setDimension] = useState<"MASS" | "VOLUME" | "COUNT">("MASS");
  const base = { MASS: "grams (g)", VOLUME: "millilitres (ml)", COUNT: "pieces" }[dimension];
  return (
    <FormDialog trigger={<><Plus /> Add unit</>} triggerProps={{ size: "sm" }} title="Add a unit" description="The size cannot be changed later, because past records depend on it." submitLabel="Add unit" success="Unit added" onSubmit={(values) => api("/api/units", "POST", values)}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="name" label="Name" required><Input placeholder="Bag of 25 kg" /></Field>
        <Field name="code" label="Short name" required><Input placeholder="bag25" maxLength={12} /></Field>
        <Field name="dimension" label="Measures"><Select value={dimension} onChange={(e) => setDimension(e.target.value as typeof dimension)}><option value="MASS">Weight</option><option value="VOLUME">Volume</option><option value="COUNT">Count</option></Select></Field>
        <Field name="conversionFactorToBase" label={`Size in ${base}`} required><NumberInput placeholder={dimension === "COUNT" ? "12" : "25000"} /></Field>
      </div>
    </FormDialog>
  );
}
