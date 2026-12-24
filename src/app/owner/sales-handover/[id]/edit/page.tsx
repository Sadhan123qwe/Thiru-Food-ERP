import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page";
import { ownerPage } from "@/lib/auth/page";
import { dateString, today } from "@/lib/dates";
import { orNotFound } from "@/lib/page-data";
import { listFinishedGoods } from "@/modules/finished-goods/service";
import { getHandover } from "@/modules/sales-handover/service";
import { HandoverForm } from "../../handover-form";

export const metadata: Metadata = { title: "Edit handover" };

export default async function EditHandoverPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const [handover, stock] = await Promise.all([orNotFound(id, () => getHandover(actor, id), notFound), listFinishedGoods(actor, { pageSize: 100 })]);
  if (handover.status !== "DRAFT") redirect(`/owner/sales-handover/${id}`);
  const chosen = new Set(handover.items.map((i) => i.productId));
  return (
    <>
      <PageHeader title={`Edit ${handover.handoverNumber}`} back={{ href: `/owner/sales-handover/${id}`, label: handover.handoverNumber }} />
      <HandoverForm
        today={today()} products={stock.rows.filter((r) => r.available > 0 || chosen.has(r.productId)).map((r) => ({ id: r.productId, productName: r.productName, available: r.available }))}
        handover={{ id, handoverDate: dateString(handover.handoverDate), receivedBy: handover.receivedBy, notes: handover.notes ?? "", quantities: Object.fromEntries(handover.items.map((i) => [i.productId, String(i.quantityPackets)])) }}
      />
    </>
  );
}
