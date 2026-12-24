"use client";
import { Plus } from "lucide-react";
import { FormDialog } from "@/components/forms/form";
import { UnitSelect } from "@/components/forms/unit-select";
import { Checkbox, Field, Input, NumberInput, Textarea } from "@/components/ui/field";
import { api } from "@/lib/http/client";
import type { UnitOption } from "@/modules/units/options";

interface ProductValues {
  id: string; productCode: string; productName: string; category: string | null; description: string | null; packetSize: string; packetSizeUnitId: string; sellingPrice: string | null; status: "ACTIVE" | "INACTIVE";
}

export function ProductDialog({ units, product }: { units: UnitOption[]; product?: ProductValues }) {
  return (
    <FormDialog
      trigger={product ? "Edit product" : <><Plus /> Add product</>}
      triggerProps={{ variant: product ? "secondary" : "primary" }}
      title={product ? "Edit product" : "Add product"}
      submitLabel={product ? "Save changes" : "Add product"}
      success={product ? "Product saved" : "Product added"}
      onSubmit={(values) => {
        const body = { ...values, status: !product || values.isActive === "on" ? "ACTIVE" : "INACTIVE" };
        return product ? api(`/api/products/${product.id}`, "PATCH", body) : api("/api/products", "POST", body);
      }}
    >
      <Field name="productName" label="Product name" required><Input defaultValue={product?.productName} placeholder="For example Ragi Dosa Mix" /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="productCode" label="Code" required={Boolean(product)} hint={product ? undefined : "Leave empty to number automatically."}><Input defaultValue={product?.productCode} /></Field>
        <Field name="category" label="Category"><Input defaultValue={product?.category ?? ""} placeholder="For example Dosa mix" /></Field>
      </div>
      <div className="grid grid-cols-[1fr_6rem] gap-3 sm:grid-cols-[1fr_6rem_1fr]">
        <Field name="packetSize" label="Packet size" required><NumberInput defaultValue={product?.packetSize} /></Field>
        <Field name="packetSizeUnitId" label="Unit"><UnitSelect units={units} defaultValue={product?.packetSizeUnitId ?? units.find((u) => u.code === "g")?.id} /></Field>
        <Field name="sellingPrice" label="Selling price (₹)" className="col-span-2 sm:col-span-1"><NumberInput defaultValue={product?.sellingPrice ?? ""} /></Field>
      </div>
      <Field name="description" label="Description"><Textarea rows={2} defaultValue={product?.description ?? ""} /></Field>
      {product ? <Checkbox name="isActive" defaultChecked={product.status === "ACTIVE"} label="Active (can be planned)" /> : null}
    </FormDialog>
  );
}
