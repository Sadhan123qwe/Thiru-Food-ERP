import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, single, type SearchParams } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { employeePage } from "@/lib/auth/page";
import { myOrders } from "@/modules/employee-workspace/service";
import { OrderCard } from "../order-card";

export const metadata: Metadata = { title: "My orders" };

export default async function MyOrdersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await employeePage();
  const scope = single(await searchParams).scope === "done" ? "done" : "open";
  const orders = await myOrders(actor, scope);
  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl leading-none text-brand">My orders</h1>
      <nav aria-label="Filter orders" className="glass grid grid-cols-2 rounded-full border p-1">
        {([["open", "Open"], ["done", "Completed"]] as const).map(([value, label]) => <Link key={value} href={`?scope=${value}`} aria-current={scope === value ? "page" : undefined} className={cn("grid h-11 place-items-center rounded-full", scope === value ? "bg-brand-tint font-semibold text-brand-strong" : "text-soft")}>{label}</Link>)}
      </nav>
      {orders.length === 0 ? <Card><EmptyState title={scope === "open" ? "No open orders" : "No completed orders yet"} /></Card> : orders.map((order) => <OrderCard key={order.id} order={order} showDate />)}
    </div>
  );
}
