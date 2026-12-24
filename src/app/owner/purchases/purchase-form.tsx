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
import { formatMoney } from "@/lib/format";
import { api } from "@/lib/http/client";
import { newRequestKey } from "@/lib/request-key";
import type { UnitOption } from "@/modules/units/options";

export interface MaterialOption { id: string; materialName: string; defaultPurchaseUnitId: string | null; baseUnit: { id: string; dimension: UnitOption["dimension"] } }
interface Line { key: number; rawMaterialId: string; quantity: string; unitId: string; unitPrice: string; expiryDate: string; supplierBatchNumber: string }
const EMPTY = { rawMaterialId: "", quantity: "", unitId: "", unitPrice: "", expiryDate: "", supplierBatchNumber: "" };
export interface PurchaseValues { id: string; supplierId: string; purchaseDate: string; invoiceNumber: string; notes: string; items: Omit<Line, "key">[] }

const lineTotal = (line: Line) => {
  const valid = (value: string) => /^\d*\.?\d+$|^\d+\.$/.test(value);
  return valid(line.quantity) && valid(line.unitPrice) ? new Decimal(line.quantity).times(line.unitPrice).toDecimalPlaces(2, Decimal.ROUND_HALF_UP) : new Decimal(0);
};

export function PurchaseForm({ suppliers, materials, units, today, purchase }: {
  suppliers: { id: string; supplierName: string }[]; materials: MaterialOption[]; units: UnitOption[]; today: string; purchase?: PurchaseValues;
}) {
  const [requestKey] = useState(newRequestKey);
  const [nextKey, setNextKey] = useState(purchase?.items.length ?? 1);
  const [lines, setLines] = useState<Line[]>(() =>
    purchase ? purchase.items.map((item, key) => ({ key, ...item })) : [{ key: 0, ...EMPTY }],
  );
  const { run, pending, errors, error } = useAction();
  const change = (key: number, values: Partial<Line>) => setLines((all) => all.map((line) => (line.key === key ? { ...line, ...values } : line)));
  const total = lines.reduce((sum, line) => sum.plus(lineTotal(line)), new Decimal(0));

  return (
    <FieldErrors value={errors}>
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          const post = submitter?.value === "post";
          const values = Object.fromEntries(new FormData(event.currentTarget));
          const body = {
            supplierId: values.supplierId, purchaseDate: values.purchaseDate, invoiceNumber: values.invoiceNumber, notes: values.notes,
            items: lines.map(({ rawMaterialId, quantity, unitId, unitPrice, expiryDate, supplierBatchNumber }) => ({ rawMaterialId, quantity, unitId, unitPrice, expiryDate, supplierBatchNumber })),
          };
          void run(
            async () => {
              if (!purchase) return api<{ id: string }>("/api/purchases", "POST", { ...body, post, idempotencyKey: requestKey });
              const saved = await api<{ id: string }>(`/api/purchases/${purchase.id}`, "PATCH", body);
              if (post) await api(`/api/purchases/${purchase.id}/post`, "POST");
              return saved;
            },
            { success: post ? "Purchase posted. Stock is updated." : "Draft saved. Stock is unchanged.", redirect: (saved) => `/owner/purchases/${saved.id}` },
          );
        }}
      >
        <Card>
          <CardBody className="grid gap-4 pt-5 sm:grid-cols-3">
            <Field name="supplierId" label="Supplier" required>
              <Select defaultValue={purchase?.supplierId ?? ""}>
                <option value="" disabled>Choose a supplier</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.supplierName}</option>)}
              </Select>
            </Field>
            <Field name="purchaseDate" label="Purchase date" required><Input type="date" defaultValue={purchase?.purchaseDate ?? today} /></Field>
            <Field name="invoiceNumber" label="Invoice number"><Input defaultValue={purchase?.invoiceNumber} /></Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Materials" description="Every line becomes its own batch with its own quantity, price and expiry date. Rate, expiry date and supplier batch are optional." />
          <CardBody className="space-y-4">
            {lines.map((line, index) => {
              const material = materials.find((m) => m.id === line.rawMaterialId);
              return (
                <div key={line.key} className="grid grid-cols-6 items-start gap-3 border-b pb-4 last:border-0 xl:grid-cols-[minmax(0,1fr)_6.5rem_5.5rem_7rem_10rem_8.5rem_7.5rem_2.75rem] xl:border-0 xl:pb-0">
                  <Field name={`items.${index}.rawMaterialId`} label="Material" className="col-span-6 xl:col-span-1">
                    <Select
                      value={line.rawMaterialId}
                      required
                      onChange={(event) => {
                        const next = materials.find((m) => m.id === event.target.value);
                        change(line.key, { rawMaterialId: event.target.value, unitId: next?.defaultPurchaseUnitId ?? next?.baseUnit.id ?? "" });
                      }}
                    >
                      <option value="" disabled>Choose a material</option>
                      {materials.map((m) => <option key={m.id} value={m.id}>{m.materialName}</option>)}
                    </Select>
                  </Field>
                  <Field name={`items.${index}.quantity`} label="Quantity" className="col-span-2 xl:col-span-1"><NumberInput required value={line.quantity} onChange={(e) => change(line.key, { quantity: e.target.value })} /></Field>
                  <Field name={`items.${index}.unitId`} label="Unit" className="col-span-2 xl:col-span-1">
                    <UnitSelect units={units} dimension={material?.baseUnit.dimension ?? "NONE"} disabled={!material} value={line.unitId} onChange={(e) => change(line.key, { unitId: e.target.value })} />
                  </Field>
                  <Field name={`items.${index}.unitPrice`} label="Rate (₹)" className="col-span-2 xl:col-span-1"><NumberInput value={line.unitPrice} onChange={(e) => change(line.key, { unitPrice: e.target.value })} /></Field>
                  <Field name={`items.${index}.expiryDate`} label="Expiry date" className="col-span-6 sm:col-span-3 xl:col-span-1"><Input type="date" value={line.expiryDate} onChange={(e) => change(line.key, { expiryDate: e.target.value })} /></Field>
                  <Field name={`items.${index}.supplierBatchNumber`} label="Supplier batch" className="col-span-6 sm:col-span-3 xl:col-span-1"><Input value={line.supplierBatchNumber} onChange={(e) => change(line.key, { supplierBatchNumber: e.target.value })} /></Field>
                  <div className="col-span-5 xl:col-span-1 xl:text-right">
                    <p className="text-sm font-medium xl:mb-1.5">Amount</p>
                    <p className="tabular-nums xl:leading-11">{formatMoney(lineTotal(line))}</p>
                  </div>
                  <Button variant="ghost" size="icon" className="justify-self-end xl:mt-6.5" aria-label={`Remove ${material?.materialName ?? "line"}`} disabled={lines.length === 1}
                    onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}><Trash2 /></Button>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
              <Button variant="secondary" onClick={() => { setLines((all) => [...all, { key: nextKey, ...EMPTY }]); setNextKey(nextKey + 1); }}><Plus /> Add material</Button>
              <p className="text-lg font-semibold tabular-nums">Total {formatMoney(total)}</p>
            </div>
          </CardBody>
        </Card>
        <Card><CardBody className="pt-5"><Field name="notes" label="Notes"><Textarea rows={2} defaultValue={purchase?.notes} /></Field></CardBody></Card>
        <FormError error={error} />
        <div className="flex flex-wrap justify-end gap-2">
          <SubmitButton pending={pending} variant="secondary" value="draft">Save as draft</SubmitButton>
          <SubmitButton pending={pending} value="post">Post and add to stock</SubmitButton>
        </div>
      </form>
    </FieldErrors>
  );
}
