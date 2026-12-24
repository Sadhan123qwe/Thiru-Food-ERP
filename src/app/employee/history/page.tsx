import type { Metadata } from "next";
import { History } from "lucide-react";
import { EmptyState, Pagination, single, type SearchParams } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { canReport } from "@/domain/order-state";
import { employeePage } from "@/lib/auth/page";
import { myReports } from "@/modules/production-reports/service";
import { ReportList } from "../report-list";

export const metadata: Metadata = { title: "Production history" };

export default async function HistoryPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await employeePage();
  const params = single(await searchParams);
  const result = await myReports(actor, { page: Number(params.page) || 1 });
  return (
    <div className="space-y-5">
      <h1 className="font-display text-4xl leading-none text-brand">Production history</h1>
      {result.rows.length === 0 ? <Card><EmptyState icon={History} title="No reports yet">Your reports appear here after you save or send them.</EmptyState></Card> : (
        <>
          <ReportList showProduct reports={result.rows.map((r) => ({ ...r, order: { id: r.productionOrder.id, productName: r.productionOrder.productNameSnapshot, open: canReport(r.productionOrder.status) } }))} />
          <Card><Pagination {...result} params={params} /></Card>
        </>
      )}
    </div>
  );
}
