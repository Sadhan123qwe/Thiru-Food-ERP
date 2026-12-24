import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader, single, type SearchParams } from "@/components/shared/page";
import { canReport } from "@/domain/order-state";
import { employeePage } from "@/lib/auth/page";
import { orNotFound } from "@/lib/page-data";
import { myOrder } from "@/modules/employee-workspace/service";
import { ReportForm } from "./report-form";

export const metadata: Metadata = { title: "Report progress" };

export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const actor = await employeePage();
  const { id } = await params;
  const { draft: draftId, corrects } = single(await searchParams);
  const order = await orNotFound(id, () => myOrder(actor, id), notFound);
  if (!canReport(order.status)) redirect(`/employee/orders/${id}`);
  const draft = draftId ? order.reports.find((r) => r.id === draftId && r.status === "DRAFT") : undefined;
  // A correction starts from the figures the owner rejected.
  const rejected = !draft && corrects ? order.reports.find((r) => r.id === corrects && r.status === "REJECTED" && !r.replacedBy) : undefined;
  const source = draft ?? rejected;
  const text = (value: { toString(): string }) => (Number(value.toString()) ? value.toString() : "");
  return (
    <>
      <PageHeader title={rejected ? "Correct your report" : "Report progress"} description={order.productNameSnapshot} back={{ href: `/employee/orders/${id}`, label: "Production sheet" }} />
      <ReportForm
        order={{ id, target: order.targetPackets, extra: order.overproductionAllowance, good: order.completedGoodPackets, rejected: order.rejectedPackets }}
        materials={order.materials.map((m) => ({ id: m.rawMaterialId, name: m.materialName, unit: m.unitCode, perPacket: m.perPacket.toString(), held: m.held.toString() }))}
        colleagues={order.colleagues}
        draftId={draft?.id}
        corrects={rejected ? { id: rejected.id, reportNumber: rejected.reportNumber, reason: rejected.reviewNotes } : undefined}
        start={source ? {
          good: String(source.goodPacketsProduced || ""), rejected: String(source.rejectedPackets || ""), notes: source.notes ?? "",
          materials: Object.fromEntries(source.materials.map((m) => [m.rawMaterialId, { consumed: text(m.actualConsumedBase), returned: text(m.returnedBase), wasted: text(m.wastedBase), wastageReason: m.wastageReason ?? "" }])),
        } : undefined}
      />
    </>
  );
}
