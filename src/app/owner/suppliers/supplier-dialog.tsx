"use client";
import { Plus } from "lucide-react";
import { FormDialog } from "@/components/forms/form";
import { Checkbox, Field, Input, Textarea } from "@/components/ui/field";
import { api } from "@/lib/http/client";

interface SupplierValues {
  id: string; supplierName: string; contactPerson: string | null; phone: string | null; email: string | null; address: string | null; notes: string | null; isActive: boolean;
}

export function SupplierDialog({ supplier }: { supplier?: SupplierValues }) {
  return (
    <FormDialog
      trigger={supplier ? "Edit" : <><Plus /> Add supplier</>}
      triggerProps={supplier ? { variant: "ghost", size: "sm" } : { variant: "primary" }}
      title={supplier ? "Edit supplier" : "Add supplier"}
      submitLabel={supplier ? "Save changes" : "Add supplier"}
      success={supplier ? "Supplier saved" : "Supplier added"}
      onSubmit={(values) => {
        const body = { ...values, isActive: supplier ? values.isActive === "on" : true };
        return supplier ? api(`/api/suppliers/${supplier.id}`, "PATCH", body) : api("/api/suppliers", "POST", body);
      }}
    >
      <Field name="supplierName" label="Supplier name" required><Input defaultValue={supplier?.supplierName} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="contactPerson" label="Contact person"><Input defaultValue={supplier?.contactPerson ?? ""} /></Field>
        <Field name="phone" label="Phone"><Input type="tel" defaultValue={supplier?.phone ?? ""} /></Field>
      </div>
      <Field name="email" label="E-mail"><Input type="email" defaultValue={supplier?.email ?? ""} /></Field>
      <Field name="address" label="Address"><Input defaultValue={supplier?.address ?? ""} /></Field>
      <Field name="notes" label="Notes"><Textarea rows={2} defaultValue={supplier?.notes ?? ""} /></Field>
      {supplier ? <Checkbox name="isActive" defaultChecked={supplier.isActive} label="Active (offered when recording purchases)" /> : null}
    </FormDialog>
  );
}
