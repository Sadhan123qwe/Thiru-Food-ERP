"use client";
import { useState } from "react";
import { FormDialog } from "@/components/forms/form";
import { Field, NumberInput, Select, Textarea } from "@/components/ui/field";
import { api } from "@/lib/http/client";

export function AdjustPacketsDialog({ productId }: { productId: string }) {
  const [direction, setDirection] = useState("OUT");
  return (
    <FormDialog trigger="Adjust stock" title="Adjust finished stock" description="For opening stock, count differences and damaged packets." submitLabel="Save adjustment" success="Stock adjusted"
      onSubmit={(values, { requestKey }) => api(`/api/finished-goods/${productId}/adjustments`, "POST", { ...values, idempotencyKey: requestKey })}>
      <Field name="direction" label="What happened?"><Select value={direction} onChange={(e) => setDirection(e.target.value)}><option value="OUT">Remove packets</option><option value="IN">Add packets</option></Select></Field>
      <Field name="packets" label="Packets" required><NumberInput whole /></Field>
      <Field name="reason" label="Reason">
        <Select key={direction}>
          {direction === "OUT" ? <><option value="DAMAGED">Damaged</option><option value="EXPIRED">Expired</option></> : <option value="OPENING_STOCK">Opening stock</option>}
          <option value="STOCK_COUNT">Stock count difference</option><option value="OTHER">Other (describe below)</option>
        </Select>
      </Field>
      <Field name="notes" label="Notes"><Textarea rows={2} /></Field>
    </FormDialog>
  );
}
