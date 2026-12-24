import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";
import { EmptyState, TextLink } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { employeePage } from "@/lib/auth/page";
import { formatDate, today } from "@/lib/dates";
import { myDashboard } from "@/modules/employee-workspace/service";
import { OrderCard } from "../order-card";

export const metadata: Metadata = { title: "My work" };

export default async function EmployeeDashboard() {
  const actor = await employeePage();
  const data = await myDashboard(actor);
  // The order to work on now: one that has started, or else the first that is ready.
  const current = data.today.find((o) => o.status === "IN_PROGRESS" || o.status === "PARTIALLY_COMPLETED") ?? data.today.find((o) => o.status === "MATERIALS_ISSUED") ?? data.today[0];
  return (
    <div className="space-y-6">
      <header><h1 className="font-display text-4xl leading-none text-brand">Hello, {actor.name}</h1><p className="mt-1 text-soft">{formatDate(today())}</p></header>
      {data.goodToday + data.rejectedToday > 0 ? <p className="rounded-card bg-brand-tint px-5 py-4 text-brand-strong">You reported <strong>{data.goodToday} good</strong> and {data.rejectedToday} rejected packets today.</p> : null}
      {data.drafts > 0 ? <p className="rounded-card bg-warn-tint px-5 py-4 text-warn">You have {data.drafts} report{data.drafts === 1 ? "" : "s"} saved as draft and not sent yet. See <TextLink href="/employee/history" className="text-warn underline">History</TextLink>.</p> : null}
      <section className="space-y-4">
        <h2 className="sr-only">Today&apos;s work</h2>
        {data.today.length === 0 ? <Card><EmptyState icon={ClipboardList} title="No work is assigned to you today">New orders appear here as soon as the owner assigns them.</EmptyState></Card> : data.today.map((order) => <OrderCard key={order.id} order={order} large={order.id === current?.id} />)}
      </section>
      {data.upcoming.length > 0 ? <section className="space-y-4"><h2 className="font-display text-3xl leading-none text-brand">Coming up</h2>{data.upcoming.map((order) => <OrderCard key={order.id} order={order} showDate />)}</section> : null}
    </div>
  );
}
