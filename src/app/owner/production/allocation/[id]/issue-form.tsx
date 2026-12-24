"use client";
import { useState } from "react";
import { FormError, SubmitButton } from "@/components/forms/form";
import { UnitSelect } from "@/components/forms/unit-select";
import { useAction } from "@/components/forms/use-action";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FieldErrors, Input, NumberInput, Select } from "@/components/ui/field";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import type { BatchOption } from "@/lib/batch-label";
import { formatQuantity } from "@/lib/format";
import { api } from "@/lib/http/client";
import { newRequestKey } from "@/lib/request-key";
import type { UnitOption } from "@/modules/units/options";

interface Row { rawMaterialId: string; materialName: string; unitCode: string; required: string; available: string; issued: string; remaining: string; shortage: string; batches: BatchOption[] }

export function IssueForm({ orderId, materials, units, complete }: { orderId: string; materials: Row[]; units: UnitOption[]; complete: boolean }) {
  const [requestKey] = useState(newRequestKey);
  // Suggest what is still needed, limited to what the store has.
  const [entries, setEntries] = useState(() => Object.fromEntries(materials.map((m) => {
    const suggestion = Number(m.remaining) <= Number(m.available) ? m.remaining : m.available;
    return [m.rawMaterialId, { quantity: Number(suggestion) > 0 ? suggestion : "", unitId: units.find((u) => u.code === m.unitCode)?.id ?? "", batchId: "" }];
  })));
  const { run, pending, errors, error } = useAction();
  return (
    <FieldErrors value={errors}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const notes = new FormData(event.currentTarget).get("notes");
          const items = materials.map((m) => ({ rawMaterialId: m.rawMaterialId, ...entries[m.rawMaterialId]! })).filter((i) => Number(i.quantity) > 0);
          void run(() => api(`/api/production-orders/${orderId}/material-issues`, "POST", { items, notes, post: true, idempotencyKey: requestKey }), { success: "Material issued. Store stock is updated." });
        }}
      >
        <Card>
          <CardHeader title="Ingredients" description={complete ? "Everything the recipe needs has been issued. Enter a quantity and a note to issue extra." : "The remaining quantity is filled in. Change it to issue only a part. The batch that expires first is used first, unless you choose one."} />
          <Table>
            <THead><tr><Th>Ingredient</Th><Th numeric>Required</Th><Th numeric>Issued</Th><Th numeric>Remaining</Th><Th numeric>In store</Th><Th className="min-w-56">Issue now</Th><Th className="min-w-60">From batch</Th></tr></THead>
            <TBody>
              {materials.map((m) => {
                const entry = entries[m.rawMaterialId]!;
                const set = (values: Partial<typeof entry>) => setEntries((all) => ({ ...all, [m.rawMaterialId]: { ...entry, ...values } }));
                return (
                  <tr key={m.rawMaterialId}>
                    <Td><p className="font-medium">{m.materialName}</p>{Number(m.shortage) > 0 ? <Badge tone="bad">Short by {formatQuantity(m.shortage, m.unitCode)}</Badge> : null}</Td>
                    <Td numeric>{formatQuantity(m.required, m.unitCode)}</Td><Td numeric>{formatQuantity(m.issued, m.unitCode)}</Td><Td numeric className="font-medium">{formatQuantity(m.remaining, m.unitCode)}</Td><Td numeric>{formatQuantity(m.available, m.unitCode)}</Td>
                    <Td>
                      <div className="flex gap-2">
                        <Field label={`Quantity of ${m.materialName} to issue`} hideLabel className="flex-1"><NumberInput value={entry.quantity} placeholder="0" onChange={(e) => set({ quantity: e.target.value })} /></Field>
                        <Field label={`Unit for ${m.materialName}`} hideLabel className="w-20"><UnitSelect units={units} dimension={units.find((u) => u.code === m.unitCode)?.dimension} value={entry.unitId} onChange={(e) => set({ unitId: e.target.value })} /></Field>
                      </div>
                    </Td>
                    <Td>
                      <Field label={`Batch of ${m.materialName}`} hideLabel>
                        <Select value={entry.batchId} onChange={(e) => set({ batchId: e.target.value })}>
                          <option value="">Automatic (expires first)</option>
                          {m.batches.map((b) => <option key={b.id} value={b.id} disabled={b.expired}>{b.label}</option>)}
                        </Select>
                      </Field>
                    </Td>
                  </tr>
                );
              })}
            </TBody>
          </Table>
          <CardBody className="space-y-4 border-t pt-4">
            <Field name="notes" label="Note" hint="Required only when you issue more than the recipe needs."><Input /></Field>
            <FormError error={error} fields={errors} />
            <div className="flex justify-end"><SubmitButton pending={pending} disabled={pending || !Object.values(entries).some((e) => Number(e.quantity) > 0)}>Issue material</SubmitButton></div>
          </CardBody>
        </Card>
      </form>
    </FieldErrors>
  );
}
