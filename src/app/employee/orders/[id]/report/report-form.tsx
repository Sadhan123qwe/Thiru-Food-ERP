"use client";
import { Decimal } from "decimal.js";
import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { ProgressVine, VineNumber } from "@/components/brand/progress-vine";
import { FormError, SubmitButton } from "@/components/forms/form";
import { useAction } from "@/components/forms/use-action";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog";
import { Field, FieldErrors, Input, NumberInput, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { formatQuantity } from "@/lib/format";
import { api } from "@/lib/http/client";
import { newRequestKey } from "@/lib/request-key";

interface Material { id: string; name: string; unit: string; perPacket: string; held: string }
interface Usage { consumed: string; returned: string; wasted: string; wastageReason: string }
interface Values { good: string; rejected: string; notes: string; materials: Record<string, Usage> }
const NONE: Usage = { consumed: "", returned: "", wasted: "", wastageReason: "" };
const amount = (value: string) => (/^\d*\.?\d+$/.test(value) ? new Decimal(value) : new Decimal(0));

/** A number to type, or to change by one with a large button on each side. */
function PacketCounter({ name, label, one, value, onChange, room, large }: { name: string; label: string; one: string; value: string; onChange: (value: string) => void; room: number; large?: boolean }) {
  const packets = Number(value) || 0;
  const step = large ? "size-16 [&_svg]:size-7" : "size-12 [&_svg]:size-5";
  return (
    <Field name={name} label={label} className="[&>label]:text-center [&>label]:text-base">
      <div className="mx-auto grid max-w-90 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
        <Button variant="secondary" aria-label={`One ${one} less`} disabled={packets <= 0} className={cn("p-0", step)} onClick={() => onChange(packets > 1 ? String(packets - 1) : "")}><Minus /></Button>
        <NumberInput whole placeholder="0" className={cn("text-center font-semibold", large ? "h-16 text-4xl sm:text-4xl" : "h-12 text-2xl sm:text-2xl")} value={value} onChange={(e) => onChange(e.target.value)} />
        <Button variant={large ? "primary" : "secondary"} aria-label={`One ${one} more`} disabled={room <= 0} className={cn("p-0", step)} onClick={() => onChange(String(packets + 1))}><Plus /></Button>
      </div>
    </Field>
  );
}

export function ReportForm({ order, materials, colleagues, draftId, corrects, start }: {
  order: { id: string; target: number; extra: number; good: number; rejected: number }; materials: Material[]; colleagues: string[];
  /** An unsent report to continue. */
  draftId?: string;
  /** The rejected report that this one replaces. */
  corrects?: { id: string; reportNumber: string; reason: string | null };
  start?: Values;
}) {
  const [requestKey] = useState(newRequestKey);
  const [good, setGood] = useState(start?.good ?? "");
  const [rejected, setRejected] = useState(start?.rejected ?? "");
  const [notes, setNotes] = useState(start?.notes ?? "");
  const [usage, setUsage] = useState<Record<string, Usage>>(start?.materials ?? {});
  const [confirming, setConfirming] = useState(false);
  const { run, pending, errors, error } = useAction();

  const made = (Number(good) || 0) + (Number(rejected) || 0);
  const left = order.target + order.extra - order.good - order.rejected;
  const toGo = Math.max(0, order.target - order.good - order.rejected - made);
  const rows = materials.map((m) => {
    const entry = usage[m.id] ?? NONE;
    const remaining = new Decimal(m.held).minus(amount(entry.consumed)).minus(amount(entry.returned)).minus(amount(entry.wasted));
    return { ...m, entry, remaining, needsReason: amount(entry.wasted).greaterThan(0) && !entry.wastageReason.trim() };
  });
  const change = (id: string, values: Partial<Usage>) => setUsage((all) => ({ ...all, [id]: { ...(all[id] ?? NONE), ...values } }));
  const fillFromRecipe = () => setUsage((all) => Object.fromEntries(materials.map((m) => [m.id, { ...(all[m.id] ?? NONE), consumed: Decimal.min(new Decimal(m.perPacket).times(made), m.held).toString() }])));
  const blocked = made > left || rows.some((r) => r.remaining.isNegative() || r.needsReason);
  const nothingUsed = made > 0 && rows.every((r) => amount(r.entry.consumed).isZero());

  const send = (submit: boolean) => {
    const body = {
      goodPackets: good || 0, rejectedPackets: rejected || 0, notes, submit,
      materials: rows.map(({ id, entry }) => ({ rawMaterialId: id, consumed: entry.consumed || "0", returned: entry.returned || "0", wasted: entry.wasted || "0", wastageReason: entry.wastageReason })),
    };
    return run(
      () => (draftId ? api(`/api/production-reports/${draftId}`, "PATCH", body) : api(`/api/production-orders/${order.id}/reports`, "POST", { ...body, replacesReportId: corrects?.id, idempotencyKey: requestKey })),
      { success: submit ? "Report sent. The owner will check it." : "Draft saved. It is not sent yet.", redirect: `/employee/orders/${order.id}`, onSuccess: () => setConfirming(false) },
    );
  };

  return (
    <FieldErrors value={errors}>
      <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); setConfirming(true); }}>
        {corrects ? <p className="rounded-card bg-bad-tint px-5 py-4 text-bad">The owner rejected {corrects.reportNumber}{corrects.reason ? `: ${corrects.reason}` : ""}. Your old figures are filled in. Correct them and send the report again.</p> : null}
        <Card>
          <CardHeader title={corrects ? "Packets" : "Packets since your last report"} description={`${left} of ${order.target + order.extra} packets are still open.${colleagues.length > 0 ? ` Enter only your own packets. What ${colleagues.join(", ")} reported is already counted.` : ""}`} />
          <CardBody className="space-y-5">
            <ProgressVine made={order.good} added={Number(good) || 0} left={(Number(good) || 0) + toGo} className="mx-auto max-w-95">
              <VineNumber>{order.good + (Number(good) || 0)}</VineNumber>
              <p className="mt-1 text-lg leading-snug">of {order.target} packets</p>
              <p className="text-soft">{toGo} to go</p>
            </ProgressVine>
            <PacketCounter large name="goodPackets" label="Good packets" one="good packet" value={good} onChange={setGood} room={left - made} />
            <PacketCounter name="rejectedPackets" label="Rejected packets" one="rejected packet" value={rejected} onChange={setRejected} room={left - made} />
            {made > left ? <p role="alert" className="text-center text-bad">That is more than the {left} packets still open. Ask the owner if you made extra packets.</p> : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Material" description="Enter what you used, brought back to the store and wasted."><Button variant="secondary" disabled={made === 0} onClick={fillFromRecipe}>Fill in from recipe</Button></CardHeader>
          <div className="divide-y border-t">
            {rows.map((m) => (
              <fieldset key={m.id} className="px-5 py-4">
                <legend className="float-left mb-0.5 w-full text-base font-semibold sm:mb-2 sm:w-auto">{m.name}</legend>
                <p className={cn("mb-2 text-sm sm:text-right", m.remaining.isNegative() ? "font-semibold text-bad" : "text-soft")}>{m.remaining.isNegative() ? `${formatQuantity(m.remaining.abs(), m.unit)} too much` : `${formatQuantity(m.remaining, m.unit)} left with you`}</p>
                <div className="clear-both grid grid-cols-3 gap-3">
                  {([["consumed", "Used"], ["returned", "Returned"], ["wasted", "Wasted"]] as const).map(([key, label]) => <Field key={key} label={`${label} (${m.unit})`}><NumberInput className="h-12 sm:text-base" placeholder="0" value={m.entry[key]} onChange={(e) => change(m.id, { [key]: e.target.value })} /></Field>)}
                </div>
                {amount(m.entry.wasted).greaterThan(0) ? <Field label="Why was it wasted?" required className="mt-3" error={m.needsReason ? "Please give a reason." : undefined}><Input className="h-12" value={m.entry.wastageReason} onChange={(e) => change(m.id, { wastageReason: e.target.value })} /></Field> : null}
              </fieldset>
            ))}
          </div>
        </Card>
        <Card><CardBody className="pt-5"><Field name="notes" label="Remarks"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything the owner should know" /></Field></CardBody></Card>
        {confirming ? null : <FormError error={error} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <SubmitButton pending={pending} size="lg" disabled={pending || blocked} className="sm:order-2">Send report</SubmitButton>
          <Button size="lg" variant="secondary" disabled={pending} onClick={() => void send(false)}>Save for later</Button>
        </div>
      </form>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent title="Send this report?" description="The owner checks it before the packets can be sold. You cannot change the report afterwards.">
          <p className="text-lg"><strong>{Number(good) || 0}</strong> good and <strong>{Number(rejected) || 0}</strong> rejected packets</p>
          <ul className="mt-3 space-y-1">
            {rows.filter((r) => !amount(r.entry.consumed).plus(amount(r.entry.returned)).plus(amount(r.entry.wasted)).isZero()).map((r) => (
              <li key={r.id}><span className="text-soft">{r.name}:</span> {([["consumed", "used"], ["returned", "returned"], ["wasted", "wasted"]] as const).filter(([k]) => amount(r.entry[k]).greaterThan(0)).map(([k, l]) => `${formatQuantity(amount(r.entry[k]), r.unit)} ${l}`).join(", ")}</li>
            ))}
          </ul>
          {nothingUsed ? <p className="mt-3 rounded-control bg-warn-tint px-4 py-3 text-warn">You have not entered any used material. Is that right?</p> : null}
          <div className="mt-4"><FormError error={error} /></div>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <DialogClose asChild><Button size="lg" variant="secondary">Go back</Button></DialogClose>
            <SubmitButton type="button" size="lg" pending={pending} onClick={() => void send(true)}>Send</SubmitButton>
          </div>
        </DialogContent>
      </Dialog>
    </FieldErrors>
  );
}
