"use client";
import { FormDialog } from "@/components/forms/form";
import { Field, Input, NumberInput, Textarea } from "@/components/ui/field";
import { api } from "@/lib/http/client";

export function EditBatchDialog({ batch }: { batch: { id: string; expiryDate: string; supplierBatchNumber: string; totalPrice: string; notes: string; fromPurchase: boolean } }) {
  return (
    <FormDialog
      trigger="Edit batch" title="Edit batch" description="Quantities cannot be changed here. Use “Adjust stock” on the material for that." success="Batch saved"
      onSubmit={(values) => api(`/api/material-batches/${batch.id}`, "PATCH", values)}
    >
      <Field name="expiryDate" label="Expiry date" hint="The last day it may be used."><Input type="date" defaultValue={batch.expiryDate} /></Field>
      <Field name="supplierBatchNumber" label="Supplier batch" hint="The batch number printed on the packing."><Input defaultValue={batch.supplierBatchNumber} /></Field>
      {batch.fromPurchase ? null : <Field name="totalPrice" label="Price of the received quantity (₹)"><NumberInput defaultValue={batch.totalPrice} /></Field>}
      <Field name="notes" label="Notes"><Textarea rows={2} defaultValue={batch.notes} /></Field>
    </FormDialog>
  );
}
