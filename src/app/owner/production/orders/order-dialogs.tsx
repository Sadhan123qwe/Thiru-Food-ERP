"use client";
import { Decimal } from "decimal.js";
import { useState } from "react";
import { AssignmentFields, type EmployeeOption, type TeamChoice } from "@/components/forms/assignment-fields";
import { FormDialog } from "@/components/forms/form";
import { Field, Input, NumberInput, Select, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatQuantity } from "@/lib/format";
import { api } from "@/lib/http/client";

export function AssignDialog({ orderId, teams, employees, assignedTeams, assigned, compact }: {
  orderId: string; teams: TeamChoice[]; employees: EmployeeOption[]; assignedTeams: string[]; assigned: string[]; compact?: boolean;
}) {
  return (
    <FormDialog
      trigger="Assign" triggerProps={compact ? { variant: "secondary", size: "sm" } : { variant: "secondary" }}
      title="Who makes this order?" description="Choose one employee, several employees or a whole team. Only they can see the order and report on it." submitLabel="Save assignment" success="Assignment saved"
      onSubmit={(_values, { form }) => api(`/api/production-orders/${orderId}/assign`, "POST", { teamIds: form.getAll("teamIds"), employeeIds: form.getAll("employeeIds") })}
    >
      <AssignmentFields teams={teams} employees={employees} value={{ teamIds: assignedTeams, employeeIds: assigned }} />
    </FormDialog>
  );
}

export function EditOrderDialog({ order }: { order: { id: string; date: string; targetPackets: number; targetLocked: boolean; priority: string; instructions: string | null; start: string; end: string } }) {
  return (
    <FormDialog
      trigger="Edit order" title="Edit order" success="Order saved"
      onSubmit={(values) => api(`/api/production-orders/${order.id}`, "PATCH", {
        targetPackets: values.targetPackets ?? order.targetPackets, priority: values.priority, instructions: values.instructions,
        plannedStartAt: values.start ? `${order.date}T${values.start}` : null, plannedEndAt: values.end ? `${order.date}T${values.end}` : null,
      })}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field name="targetPackets" label="Target packets" hint={order.targetLocked ? "Fixed, because material was issued." : undefined}><NumberInput whole defaultValue={order.targetPackets} disabled={order.targetLocked} /></Field>
        <Field name="priority" label="Priority"><Select defaultValue={order.priority}><option value="HIGH">High</option><option value="NORMAL">Normal</option><option value="LOW">Low</option></Select></Field>
        <Field name="start" label="Start at"><Input type="time" defaultValue={order.start} /></Field>
        <Field name="end" label="Finish by"><Input type="time" defaultValue={order.end} /></Field>
      </div>
      <Field name="instructions" label="Notes for the employees"><Textarea defaultValue={order.instructions ?? ""} /></Field>
    </FormDialog>
  );
}

export function OverproductionDialog({ orderId }: { orderId: string }) {
  return (
    <FormDialog trigger="Allow extra packets" title="Allow extra packets" description="Employees can then report more packets than the target." submitLabel="Allow" success="Extra packets allowed"
      onSubmit={(values) => api(`/api/production-orders/${orderId}/overproduction`, "POST", values)}>
      <Field name="extraPackets" label="Extra packets above the target" required><NumberInput whole /></Field>
      <Field name="reason" label="Reason" required><Textarea rows={2} /></Field>
    </FormDialog>
  );
}

export interface HeldMaterial { rawMaterialId: string; materialName: string; unitCode: string; held: string }

export interface Leftover extends HeldMaterial { used: string; returned: string }

const amount = (value: string) => (/^(\d+\.?\d*|\.\d+)$/.test(value) ? new Decimal(value) : new Decimal(0));

/** Completing needs an answer for every gram: allocated = used + returned + wasted. */
export function CompleteDialog({ orderId, missing, leftovers, toReview }: { orderId: string; missing: number; leftovers: Leftover[]; toReview: number }) {
  const [entries, setEntries] = useState(() => Object.fromEntries(leftovers.map((m) => [m.rawMaterialId, { consumed: m.used, returned: m.returned, wasted: "0", wastageReason: "" }])));
  const open = (m: Leftover) => { const e = entries[m.rawMaterialId]!; return new Decimal(m.held).minus(amount(e.consumed)).minus(amount(e.returned)).minus(amount(e.wasted)); };
  const settled = leftovers.every((m) => open(m).isZero());
  return (
    <FormDialog
      wide={leftovers.length > 0} trigger="Complete order" triggerProps={{ variant: "primary" }} title="Complete this order?" submitLabel="Complete order" submitDisabled={toReview > 0 || !settled} success="Order completed"
      description="No more reports can be added afterwards. You can reopen the order if needed."
      onSubmit={(values) => api(`/api/production-orders/${orderId}/complete`, "POST", {
        shortfallReason: values.shortfallReason, leftovers: leftovers.map((m) => ({ rawMaterialId: m.rawMaterialId, ...entries[m.rawMaterialId]! })),
      })}
    >
      {toReview > 0 ? <p className="rounded-control bg-warn-tint px-3.5 py-3 text-sm text-warn">{toReview === 1 ? "1 report is" : `${toReview} reports are`} still waiting for your decision. Approve or reject {toReview === 1 ? "it" : "them"} first.</p> : (
        <>
          {missing > 0 ? <Field name="shortfallReason" label={`Why are ${missing} good packets missing?`} required><Textarea rows={2} /></Field> : null}
          {leftovers.length > 0 ? (
            <div className="space-y-4">
              <div>
                <p className="font-medium">What happened to the material that is left?</p>
                <p className="text-sm text-soft">Filled in from the recipe. Change it to what really happened.</p>
              </div>
              {leftovers.map((m) => {
                const entry = entries[m.rawMaterialId]!, rest = open(m);
                const set = (values: Partial<typeof entry>) => setEntries((all) => ({ ...all, [m.rawMaterialId]: { ...entry, ...values } }));
                return (
                  <fieldset key={m.rawMaterialId} className="border-t pt-3">
                    <legend className="sr-only">{m.materialName}</legend>
                    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
                      <p><span className="font-medium">{m.materialName}</span> <span className="text-sm text-soft">{formatQuantity(m.held, m.unitCode)} left. Amounts in {m.unitCode}.</span></p>
                      <p className={cn("text-sm font-medium", rest.isZero() ? "text-ok" : "text-bad")}>{rest.isZero() ? "Adds up" : rest.isPositive() ? `${formatQuantity(rest, m.unitCode)} still open` : `${formatQuantity(rest.abs(), m.unitCode)} too much`}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      {([["consumed", "Used"], ["returned", "Returned"], ["wasted", "Wasted"]] as const).map(([key, label]) => (
                        <Field key={key} label={label}><NumberInput aria-label={`${label}: ${m.materialName}`} value={entry[key]} placeholder="0" onChange={(e) => set({ [key]: e.target.value })} /></Field>
                      ))}
                    </div>
                    {amount(entry.wasted).greaterThan(0) ? <Field label="Why was it wasted?" required className="mt-3"><Input value={entry.wastageReason} onChange={(e) => set({ wastageReason: e.target.value })} /></Field> : null}
                  </fieldset>
                );
              })}
            </div>
          ) : null}
        </>
      )}
    </FormDialog>
  );
}

export function SettleDialog({ orderId, held }: { orderId: string; held: HeldMaterial[] }) {
  return (
    <FormDialog
      wide trigger="Settle remaining material" triggerProps={{ variant: "secondary", size: "sm" }} title="Settle remaining material" success="Material settled" submitLabel="Save"
      description="Record what really happened to material that no report accounts for."
      onSubmit={(values, { requestKey }) => api(`/api/production-orders/${orderId}/settle-materials`, "POST", {
        reason: values.reason, idempotencyKey: requestKey,
        items: held.map((m) => ({ rawMaterialId: m.rawMaterialId, returned: values[`returned-${m.rawMaterialId}`] || "0", wasted: values[`wasted-${m.rawMaterialId}`] || "0", consumed: values[`consumed-${m.rawMaterialId}`] || "0" })),
      })}
    >
      {held.map((m) => (
        <fieldset key={m.rawMaterialId} className="border-b pb-4 last:border-0">
          <legend className="font-medium">{m.materialName}</legend>
          <p className="mb-2 text-sm text-soft">{formatQuantity(m.held, m.unitCode)} remaining in production. Enter the amounts in {m.unitCode}.</p>
          <div className="grid grid-cols-3 gap-3">
            {[["returned", "Returned"], ["wasted", "Wasted"], ["consumed", "Used"]].map(([key, label]) => <Field key={key} name={`${key}-${m.rawMaterialId}`} label={label!}><NumberInput placeholder="0" /></Field>)}
          </div>
        </fieldset>
      ))}
      <Field name="reason" label="Reason" required><Textarea rows={2} /></Field>
    </FormDialog>
  );
}
