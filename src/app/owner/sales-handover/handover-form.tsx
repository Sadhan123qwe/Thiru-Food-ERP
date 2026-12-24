"use client";
import { useState } from "react";
import { FormError, SubmitButton } from "@/components/forms/form";
import { useAction } from "@/components/forms/use-action";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FieldErrors, Input, NumberInput } from "@/components/ui/field";
import { TBody, TFoot, THead, Table, Td, Th } from "@/components/ui/table";
import { api } from "@/lib/http/client";
import { newRequestKey } from "@/lib/request-key";

export interface HandoverValues { id: string; handoverDate: string; receivedBy: string; notes: string; quantities: Record<string, string> }

export function HandoverForm({ products, today, handover }: { products: { id: string; productName: string; available: number }[]; today: string; handover?: HandoverValues }) {
  const [requestKey] = useState(newRequestKey);
  const [quantities, setQuantities] = useState<Record<string, string>>(handover?.quantities ?? {});
  const { run, pending, errors, error } = useAction();
  const total = Object.values(quantities).reduce((n, q) => n + (Number(q) || 0), 0);
  return (
    <FieldErrors value={errors}>
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          const confirm = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "confirm";
          const { handoverDate, receivedBy, notes } = Object.fromEntries(new FormData(event.currentTarget));
          const body = { handoverDate, receivedBy, notes, items: products.filter((p) => Number(quantities[p.id]) > 0).map((p) => ({ productId: p.id, quantityPackets: quantities[p.id] })) };
          void run(async () => {
            if (!handover) return api<{ id: string }>("/api/sales-handovers", "POST", { ...body, confirm, idempotencyKey: requestKey });
            const saved = await api<{ id: string }>(`/api/sales-handovers/${handover.id}`, "PATCH", body);
            if (confirm) await api(`/api/sales-handovers/${handover.id}/confirm`, "POST");
            return saved;
          }, { success: confirm ? "Handover confirmed. Finished stock is updated." : "Draft saved. Stock is unchanged.", redirect: (saved) => `/owner/sales-handover/${saved.id}` });
        }}
      >
        <Card><CardBody className="grid gap-4 pt-5 sm:grid-cols-3">
          <Field name="receivedBy" label="Received by" required><Input defaultValue={handover?.receivedBy} placeholder="Name of the salesperson or shop" /></Field>
          <Field name="handoverDate" label="Date" required><Input type="date" defaultValue={handover?.handoverDate ?? today} /></Field>
          <Field name="notes" label="Notes"><Input defaultValue={handover?.notes} /></Field>
        </CardBody></Card>
        <Card>
          <CardHeader title="Packets" description="Enter how many packets are handed over. Leave the rest empty." />
          <Table>
            <THead><tr><Th>Product</Th><Th numeric>Available</Th><Th numeric className="w-40">Hand over</Th></tr></THead>
            <TBody>
              {products.map((p) => {
                const tooMany = Number(quantities[p.id]) > p.available;
                return (
                  <tr key={p.id}>
                    <Td className="font-medium">{p.productName}</Td><Td numeric>{p.available.toLocaleString("en-IN")}</Td>
                    <Td><Field label={`Packets of ${p.productName}`} hideLabel error={tooMany ? `Only ${p.available} available` : undefined}><NumberInput whole placeholder="0" value={quantities[p.id] ?? ""} onChange={(e) => setQuantities((all) => ({ ...all, [p.id]: e.target.value }))} /></Field></Td>
                  </tr>
                );
              })}
            </TBody>
            <TFoot><tr><Td colSpan={2}>Total</Td><Td numeric>{total.toLocaleString("en-IN")}</Td></tr></TFoot>
          </Table>
        </Card>
        <FormError error={error} fields={errors} />
        <div className="flex flex-wrap justify-end gap-2">
          <SubmitButton pending={pending} disabled={pending || total === 0} variant="secondary" value="draft">Save as draft</SubmitButton>
          <SubmitButton pending={pending} disabled={pending || total === 0} value="confirm">Confirm handover</SubmitButton>
        </div>
      </form>
    </FieldErrors>
  );
}
