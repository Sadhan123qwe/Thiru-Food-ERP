"use client";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { AssignmentFields, type EmployeeOption, type TeamChoice } from "@/components/forms/assignment-fields";
import { FormError, SubmitButton } from "@/components/forms/form";
import { useAction } from "@/components/forms/use-action";
import { RequirementsTable, type RequirementRow } from "@/components/shared/requirements-table";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, FieldErrors, Input, NumberInput, Select } from "@/components/ui/field";
import { ApiError, api } from "@/lib/http/client";
import { newRequestKey } from "@/lib/request-key";

export interface ProductOption { id: string; productName: string; available: number; recipeVersion: number | null }
interface Line { key: number; productId: string; targetPackets: string; priority: string; start: string; end: string; instructions: string; teamIds: string[]; employeeIds: string[] }
export interface PlanValues { id: string; productionDate: string; title: string; notes: string; orders: Omit<Line, "key">[] }

export function PlanForm({ products, teams, employees, defaultDate, plan }: { products: ProductOption[]; teams: TeamChoice[]; employees: EmployeeOption[]; defaultDate: string; plan?: PlanValues }) {
  const empty = (key: number): Line => ({ key, productId: "", targetPackets: "", priority: "NORMAL", start: "", end: "", instructions: "", teamIds: [], employeeIds: [] });
  const [requestKey] = useState(newRequestKey);
  const [date, setDate] = useState(plan?.productionDate ?? defaultDate);
  const [lines, setLines] = useState<Line[]>(() => (plan ? plan.orders.map((o, key) => ({ key, ...o })) : [empty(0)]));
  const [nextKey, setNextKey] = useState(lines.length);
  const [preview, setPreview] = useState<{ rows: RequirementRow[]; problem?: string }>({ rows: [] });
  const { run, pending, errors, error } = useAction();
  const change = (key: number, values: Partial<Line>) => setLines((all) => all.map((line) => (line.key === key ? { ...line, ...values } : line)));

  // The server calculates the requirement; the browser only displays it.
  const signature = JSON.stringify(lines.filter((l) => l.productId && /^[1-9]\d*$/.test(l.targetPackets)).map((l) => ({ productId: l.productId, targetPackets: Number(l.targetPackets) })));
  useEffect(() => {
    let current = true;
    const timer = setTimeout(async () => {
      const orders = JSON.parse(signature) as unknown[];
      try {
        const rows = orders.length ? await api<RequirementRow[]>("/api/production-plans/preview", "POST", { orders }) : [];
        if (current) setPreview({ rows });
      } catch (caught) {
        if (current) setPreview({ rows: [], problem: caught instanceof ApiError ? caught.message : "The requirement could not be calculated." });
      }
    }, 350);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [signature]);

  return (
    <FieldErrors value={errors}>
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          const at = (time: string) => (time ? `${date}T${time}` : null);
          const body = {
            productionDate: date, title: values.title, notes: values.notes,
            orders: lines.map((l) => ({ productId: l.productId, targetPackets: l.targetPackets, priority: l.priority, instructions: l.instructions, plannedStartAt: at(l.start), plannedEndAt: at(l.end), teamIds: l.teamIds, employeeIds: l.employeeIds })),
          };
          void run(
            () => (plan ? api<{ id: string }>(`/api/production-plans/${plan.id}`, "PATCH", body) : api<{ id: string }>("/api/production-plans", "POST", { ...body, idempotencyKey: requestKey })),
            { success: "Plan saved as draft", redirect: (saved) => `/owner/production/plans/${saved.id}` },
          );
        }}
      >
        <Card>
          <CardBody className="grid gap-4 pt-5 sm:grid-cols-[12rem_1fr_1fr]">
            <Field name="productionDate" label="Production date" required><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field name="title" label="Title"><Input defaultValue={plan?.title} placeholder="Optional" /></Field>
            <Field name="notes" label="Notes"><Input defaultValue={plan?.notes} placeholder="Optional" /></Field>
          </CardBody>
        </Card>
        {lines.map((line, index) => {
          const product = products.find((p) => p.id === line.productId);
          return (
            <Card key={line.key}>
              <CardHeader title={product?.productName ?? `Product ${index + 1}`} description={product ? `Recipe version ${product.recipeVersion}. ${product.available.toLocaleString("en-IN")} packets in finished stock.` : undefined}>
                <Button variant="ghost" size="icon" aria-label={`Remove ${product?.productName ?? `product ${index + 1}`}`} disabled={lines.length === 1} onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}><Trash2 /></Button>
              </CardHeader>
              <CardBody className="space-y-4">
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr_1fr]">
                  <Field name={`orders.${index}.productId`} label="Product" required className="col-span-2 lg:col-span-1">
                    <Select value={line.productId} onChange={(e) => change(line.key, { productId: e.target.value })}>
                      <option value="" disabled>Choose a product</option>
                      {products.map((p) => <option key={p.id} value={p.id} disabled={p.recipeVersion === null}>{p.productName}{p.recipeVersion === null ? " (no active recipe)" : ""}</option>)}
                    </Select>
                  </Field>
                  <Field name={`orders.${index}.targetPackets`} label="Target packets" required><NumberInput whole value={line.targetPackets} onChange={(e) => change(line.key, { targetPackets: e.target.value })} /></Field>
                  <Field name={`orders.${index}.priority`} label="Priority"><Select value={line.priority} onChange={(e) => change(line.key, { priority: e.target.value })}><option value="HIGH">High</option><option value="NORMAL">Normal</option><option value="LOW">Low</option></Select></Field>
                  <Field name={`orders.${index}.plannedStartAt`} label="Start at"><Input type="time" value={line.start} onChange={(e) => change(line.key, { start: e.target.value })} /></Field>
                  <Field name={`orders.${index}.plannedEndAt`} label="Finish by"><Input type="time" value={line.end} onChange={(e) => change(line.key, { end: e.target.value })} /></Field>
                </div>
                <AssignmentFields teams={teams} employees={employees} value={{ teamIds: line.teamIds, employeeIds: line.employeeIds }} onChange={(value) => change(line.key, value)} />
                <Field name={`orders.${index}.instructions`} label="Notes for the employees"><Input value={line.instructions} placeholder="Optional" onChange={(e) => change(line.key, { instructions: e.target.value })} /></Field>
              </CardBody>
            </Card>
          );
        })}
        <Button variant="secondary" onClick={() => { setLines((all) => [...all, empty(nextKey)]); setNextKey(nextKey + 1); }}><Plus /> Add another product</Button>
        <Card aria-live="polite">
          <CardHeader title="Ingredients needed for the whole plan" description={preview.rows.length ? "Calculated from the active recipes and today's store stock." : preview.problem ?? "Choose products and targets to see the calculation."} />
          {preview.rows.length ? <RequirementsTable rows={preview.rows} /> : null}
        </Card>
        <FormError error={error} />
        <div className="flex justify-end"><SubmitButton pending={pending}>Save and review</SubmitButton></div>
      </form>
    </FieldErrors>
  );
}
