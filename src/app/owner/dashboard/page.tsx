import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Plus, TriangleAlert } from "lucide-react";
import { LeafProgress } from "@/components/brand/leaves";
import { ProgressVine, VineNumber } from "@/components/brand/progress-vine";
import { EmptyState, TextLink, single, type SearchParams } from "@/components/shared/page";
import { PriorityBadge, StatusBadge, movementLabel } from "@/components/ui/badge";
import { Button, buttonStyles } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/field";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { addDays, formatDate, formatDateTime, today } from "@/lib/dates";
import { formatMoney, formatQuantity } from "@/lib/format";
import { dateFilter } from "@/lib/validation";
import { ownerDashboard } from "@/modules/dashboard/service";

export const metadata: Metadata = { title: "Today" };

type Order = Awaited<ReturnType<typeof ownerDashboard>>["schedule"][number];
const count = (value: number, one: string, many = `${one}s`) => `${value.toLocaleString("en-IN")} ${value === 1 ? one : many}`;

function OrderRow({ order }: { order: Order }) {
  const action = order.reportsToReview > 0 ? { label: "Check report", href: `/owner/production/orders/${order.id}` } : order.status === "PLANNED" ? { label: "Issue material", href: `/owner/production/allocation/${order.id}` } : null;
  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-2 py-3">
      <LeafProgress value={order.completedGoodPackets + order.remaining > 0 ? order.completedGoodPackets / (order.completedGoodPackets + order.remaining) : 0} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2"><TextLink href={`/owner/production/orders/${order.id}`} className="font-semibold text-ink">{order.productNameSnapshot}</TextLink><PriorityBadge priority={order.priority} /></p>
        <p className="text-sm text-soft">
          {order.teams.length > 0 ? <span className="font-semibold">{order.teams.map((t) => t.team.teamName).join(", ")}: </span> : null}{order.assignments.map((a) => a.employee.fullName).join(", ") || <span className="font-semibold text-warn">Nobody yet</span>}
          {order.rejectedPackets > 0 ? `, ${order.rejectedPackets} rejected` : ""}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1"><p className="tabular-nums">{order.completedGoodPackets} of {order.targetPackets}</p><StatusBadge status={order.status} /></div>
      {action ? <div className="max-sm:basis-full max-sm:pl-13.5"><Button asChild size="sm" variant={order.reportsToReview > 0 ? "primary" : "secondary"}><Link href={action.href}>{action.label}</Link></Button></div> : null}
    </li>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const now = today();
  const date = dateFilter.parse(single(await searchParams).date) ?? now;
  const data = await ownerDashboard(actor, date);
  const { cards, schedule } = data;
  const isToday = date === now;
  const day = `from=${date}&to=${date}`;
  const sum = (value: (order: Order) => number) => schedule.reduce((total, order) => total + value(order), 0);
  const made = sum((o) => o.completedGoodPackets), target = sum((o) => o.targetPackets), rejected = sum((o) => o.rejectedPackets);
  const expired = data.batches.filter((b) => b.state === "EXPIRED"), expiring = data.batches.filter((b) => b.state === "SOON");
  const bandLink = "inline-flex min-h-10 items-center font-semibold underline underline-offset-4 outline-white hover:no-underline";

  return (
    <div className="space-y-6">
      <div className="grid items-start gap-x-8 gap-y-4 lg:grid-cols-2">
        <section aria-label="Packets made" className="mx-auto w-full max-w-155 lg:sticky lg:top-6">
          <ProgressVine made={made} left={cards.pendingPackets}>
            <VineNumber>{made.toLocaleString("en-IN")}</VineNumber>
            <p className="mt-1 leading-snug sm:text-lg">{target > 0 ? `of ${count(target, "packet")} made` : "packets made"}</p>
            <p className="text-sm text-soft sm:text-base">{target > 0 ? `${cards.pendingPackets.toLocaleString("en-IN")} to go, ${rejected.toLocaleString("en-IN")} rejected` : "Nothing is planned yet"}</p>
          </ProgressVine>
          {cards.orders > 0 ? <p className="mt-2 w-[71%] text-center"><Link href={`/owner/production/orders?${day}`} className="font-medium underline-offset-4 hover:underline">{count(cards.orders, "order")}: {cards.inProgress} in progress, {cards.completed} completed</Link></p> : null}
        </section>

        <Card>
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 px-5 pt-5 pb-3 sm:px-7">
            <div>
              <h1 className="font-display text-4xl leading-none text-brand">{isToday ? "Today's orders" : "Orders"}</h1>
              <p className="mt-1 text-soft">{formatDate(date)}</p>
            </div>
            <Button asChild><Link href={`/owner/production/plans/new?date=${date}`}><Plus /> Plan production</Link></Button>
            <div className="-ml-2 flex basis-full flex-wrap items-center gap-1 sm:ml-0 sm:gap-1.5">
              <Link href={`?date=${addDays(date, -1)}`} aria-label="Previous day" className={buttonStyles({ variant: "ghost", size: "icon" })}><ChevronLeft /></Link>
              <form method="get" className="flex items-center gap-1 sm:gap-1.5"><Field name="date" label="Day" hideLabel><Input key={date} type="date" defaultValue={date} className="w-36 px-2.5 sm:w-40 sm:px-3" /></Field><Button type="submit" variant="ghost" className="px-2.5 sm:px-4">Go</Button></form>
              <Link href={`?date=${addDays(date, 1)}`} aria-label="Next day" className={buttonStyles({ variant: "ghost", size: "icon" })}><ChevronRight /></Link>
              {isToday ? null : <TextLink href="?" className="ml-1 text-sm">Today</TextLink>}
            </div>
          </div>
          {schedule.length === 0
            ? <div className="border-t"><EmptyState title="Nothing is planned for this day"><TextLink href={`/owner/production/plans/new?date=${date}`}>Plan production</TextLink> to see it here.</EmptyState></div>
            : <ul className="divide-y border-t px-5 pb-2 sm:px-7">{schedule.map((order) => <OrderRow key={order.id} order={order} />)}</ul>}
        </Card>
      </div>

      {data.overdue > 0 || data.batches.length > 0 ? (
        <div className="flex gap-3 rounded-card bg-warn-tint px-5 py-4 text-warn">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" />
          <div className="space-y-1">
            {data.overdue > 0 ? <p>{data.overdue} order{data.overdue === 1 ? "" : "s"} from earlier days {data.overdue === 1 ? "is" : "are"} still open. <Link className="font-semibold underline" href={`/owner/production/orders?to=${addDays(date, -1)}`}>Show them</Link></p> : null}
            {expired.slice(0, 3).map((b) => <p key={b.id}>{formatQuantity(b.inStore, b.unitCode)} {b.materialName} expired on {formatDate(b.expiryDate)} and cannot be used. <Link className="font-semibold underline" href={`/owner/inventory/batches/${b.id}`}>Batch {b.batchNumber}</Link></p>)}
            {expired.length > 3 ? <p><Link className="font-semibold underline" href="/owner/inventory/batches?view=EXPIRED">All {expired.length} expired batches</Link></p> : null}
            {expiring.length > 0 ? <p>{count(expiring.length, "batch", "batches")} will expire soon, first {expiring[0]!.materialName} on {formatDate(expiring[0]!.expiryDate)}. <Link className="font-semibold underline" href="/owner/inventory/batches?view=SOON">Show {expiring.length === 1 ? "it" : "them"}</Link></p> : null}
          </div>
        </div>
      ) : null}

      <section aria-label="Stock now" className="glass-deep grid animate-rise gap-x-14 gap-y-7 rounded-card border px-5 py-5 sm:px-8 lg:grid-cols-2">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-4"><h2 className="font-display text-3xl">Buy soon</h2><Link href="/owner/purchases/new" className={bandLink}>Record purchase</Link></div>
          {data.lowStock.length === 0 ? <p className="mt-2">No material is low.</p> : (
            <ul className="mt-3 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3">
              {data.lowStock.slice(0, 6).map((m) => <li key={m.id} className="min-w-0"><p className="text-xl font-semibold tabular-nums">{m.level === "OUT" ? "None left" : formatQuantity(m.stock, m.unitCode)}</p><Link href={`/owner/inventory/raw-materials/${m.id}`} className="underline-offset-4 outline-white hover:underline">{m.materialName}</Link><p className="text-sm">alert at {formatQuantity(m.minimum, m.unitCode)}</p></li>)}
            </ul>
          )}
          <Link href={`/owner/inventory/raw-materials${cards.lowStock > 6 ? "?stock=LOW" : ""}`} className={`${bandLink} mt-3 text-sm`}>{cards.lowStock > 6 ? `All low materials (${cards.lowStock})` : `All materials (${cards.materials})`}</Link>
        </div>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-4"><h2 className="font-display text-3xl">Ready to sell</h2><Link href="/owner/sales-handover/new" className={bandLink}>Hand over</Link></div>
          {cards.waitingPackets > 0 ? <p className="mt-2">{count(cards.waitingPackets, "more packet", "more packets")} {cards.waitingPackets === 1 ? "waits" : "wait"} for your approval.</p> : null}
          {data.finished.length === 0 ? <p className="mt-2">{cards.waitingPackets > 0 ? "Nothing can be sold until you approve the reports." : "No finished packets in stock."}</p> : (
            <ul className="mt-3 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-4">
              {data.finished.map((f) => <li key={f.productId} className="min-w-0"><p className="text-xl font-semibold tabular-nums">{f.available.toLocaleString("en-IN")}</p><Link href={`/owner/finished-goods/${f.productId}`} className="underline-offset-4 outline-white hover:underline">{f.productName}</Link></li>)}
            </ul>
          )}
          <p className="mt-3 flex flex-wrap gap-x-5 text-sm"><Link href="/owner/finished-goods" className={bandLink}>{count(cards.finishedPackets, "packet")} ready</Link><Link href={`/owner/sales-handover?${day}`} className={bandLink}>{cards.handedOver.toLocaleString("en-IN")} handed over {isToday ? "today" : "that day"}</Link></p>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Reports to check" />
          {data.awaitingReview.length === 0 ? <EmptyState title="Everything is checked" /> : <ul className="divide-y border-t">{data.awaitingReview.map((r) => <li key={r.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm"><div><TextLink href={`/owner/production/orders/${r.productionOrder.id}`}>{r.productionOrder.productNameSnapshot}</TextLink><p className="text-soft">{r.employee.fullName}, {formatDateTime(r.submittedAt)}</p></div><p className="shrink-0 text-right tabular-nums">{r.goodPacketsProduced} good<br /><span className="text-soft">{r.rejectedPackets} rejected</span></p></li>)}</ul>}
        </Card>
        <Card>
          <CardHeader title="Employees" />
          {data.employees.length === 0 ? <EmptyState title="Nobody is assigned for this day" /> : <Table><THead><tr><Th>Employee</Th><Th numeric>Orders done</Th><Th numeric>Good / target</Th></tr></THead><TBody>{data.employees.map((e) => <tr key={e.id}><Td><TextLink href={`/owner/production/orders?${day}&employeeId=${e.id}`}>{e.name}</TextLink></Td><Td numeric>{e.completed} of {e.orders}</Td><Td numeric>{e.good} / {e.target}</Td></tr>)}</TBody></Table>}
        </Card>
        <Card>
          <CardHeader title="Recent purchases" />
          {data.purchases.length === 0 ? <EmptyState title="No purchases yet" /> : <ul className="divide-y border-t">{data.purchases.map((p) => <li key={p.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm"><div><TextLink href={`/owner/purchases/${p.id}`}>{p.purchaseNumber}</TextLink><p className="text-soft">{p.supplier.supplierName}, {formatDate(p.purchaseDate)}</p></div><span className="tabular-nums">{formatMoney(p.totalAmount)}</span></li>)}</ul>}
        </Card>
        <Card>
          <CardHeader title="Recently completed" />
          {data.completed.length === 0 ? <EmptyState title="No completed orders yet" /> : <ul className="divide-y border-t">{data.completed.map((o) => <li key={o.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm"><div><TextLink href={`/owner/production/orders/${o.id}`}>{o.productNameSnapshot}</TextLink><p className="text-soft">{formatDateTime(o.actualCompletedAt)}</p></div><span className="shrink-0 tabular-nums">{o.completedGoodPackets} of {o.targetPackets}</span></li>)}</ul>}
        </Card>
      </div>
      <Card>
        <CardHeader title="Recent stock movements"><Button asChild variant="secondary" size="sm"><Link href="/owner/inventory/ledger">Open ledger</Link></Button></CardHeader>
        {data.movements.length === 0 ? <EmptyState title="No movements yet" /> : <Table><THead><tr><Th>When</Th><Th>Material</Th><Th>Movement</Th><Th numeric>Quantity</Th><Th>By</Th></tr></THead><TBody>{data.movements.map((m) => <tr key={m.id}><Td className="whitespace-nowrap">{formatDateTime(m.createdAt)}</Td><Td>{m.rawMaterial.materialName}</Td><Td>{movementLabel(m.movementType)}</Td><Td numeric>{formatQuantity(m.quantityBase, m.rawMaterial.baseUnit.code)}</Td><Td>{m.createdBy.name}</Td></tr>)}</TBody></Table>}
      </Card>
    </div>
  );
}
