import Link from "next/link";
import { LeafProgress } from "@/components/brand/leaves";
import { ProgressVine, VineNumber } from "@/components/brand/progress-vine";
import { PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { myOrders } from "@/modules/employee-workspace/service";

type Order = Awaited<ReturnType<typeof myOrders>>[number];
const ACTION: Partial<Record<Order["status"], string>> = { MATERIALS_ISSUED: "Open and start", IN_PROGRESS: "Continue", PARTIALLY_COMPLETED: "Continue" };

/** `large` shows the growing ring. It is for the order to work on now. */
export function OrderCard({ order, showDate, large }: { order: Order; showDate?: boolean; large?: boolean }) {
  const { completedGoodPackets: good, rejectedPackets: rejected, targetPackets: target } = order;
  const left = order.status === "COMPLETED" ? 0 : order.remaining;
  return (
    <Card className="p-5">
      <div className="flex items-start gap-3.5">
        {large ? null : <LeafProgress value={good + left > 0 ? good / (good + left) : 0} className="mt-1 size-11" />}
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[2rem] leading-none text-brand">{order.productNameSnapshot}</h3>
          <p className="mt-1 text-soft">{order.orderNumber}{showDate ? `, ${formatDate(order.productionPlan.productionDate)}` : ""}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2"><StatusBadge status={order.status} label={order.status === "PLANNED" ? "Waiting for ingredients" : undefined} /><PriorityBadge priority={order.priority} /></div>
        </div>
      </div>
      {large ? (
        <ProgressVine made={good} left={left} className="mx-auto mt-4 max-w-105">
          <VineNumber>{good}</VineNumber>
          <p className="mt-1 text-lg leading-snug">of {target} packets</p>
          <p className="text-soft">{left} to go{rejected > 0 ? `, ${rejected} rejected` : ""}</p>
        </ProgressVine>
      ) : <p className="mt-3 text-lg"><strong>{good}</strong> of {target} packets, {left} to go</p>}
      {order.plannedEndAt ? <p className="mt-3">Finish by <strong>{formatDateTime(order.plannedEndAt)}</strong></p> : null}
      <Button asChild size="lg" variant={ACTION[order.status] ? "primary" : "secondary"} className="mt-4 w-full"><Link href={`/employee/orders/${order.id}`}>{ACTION[order.status] ?? "View sheet"}</Link></Button>
    </Card>
  );
}
