import Link from "next/link";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDateTime } from "@/lib/dates";

interface Item { id: string; reportNumber: string; goodPacketsProduced: number; rejectedPackets: number; notes: string | null; status: string; submittedAt: Date | null; createdAt: Date; reviewNotes: string | null; replacesReport: { reportNumber: string } | null; replacedBy: { reportNumber: string } | null; order: { id: string; productName: string; open: boolean } }

export function ReportList({ reports, showProduct }: { reports: Item[]; showProduct?: boolean }) {
  return (
    <Card className="divide-y">
      {reports.map((r) => (
        <div key={r.id} className="px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {showProduct ? <p className="font-semibold">{r.order.productName}</p> : null}
              <p><strong>{r.goodPacketsProduced}</strong> good, <strong>{r.rejectedPackets}</strong> rejected</p>
              <p className="text-sm text-soft">{formatDateTime(r.submittedAt ?? r.createdAt)}, {r.reportNumber}{r.replacesReport ? `, corrects ${r.replacesReport.reportNumber}` : ""}</p>
            </div>
            <StatusBadge status={r.status} label={r.status === "SUBMITTED" ? "Waiting for approval" : r.status === "DRAFT" ? "Not sent" : undefined} />
          </div>
          {r.notes ? <p className="mt-1.5 text-sm">“{r.notes}”</p> : null}
          {r.status === "REJECTED" ? <p className="mt-2 rounded-control bg-bad-tint px-3 py-2 text-sm text-bad">The owner rejected this report{r.reviewNotes ? `: ${r.reviewNotes}` : ""}. {r.replacedBy ? `You corrected it with ${r.replacedBy.reportNumber}.` : r.order.open ? "Please send a corrected one." : ""}</p> : null}
          {r.status === "REJECTED" && !r.replacedBy && r.order.open ? <Button asChild className="mt-3"><Link href={`/employee/orders/${r.order.id}/report?corrects=${r.id}`}>Correct this report</Link></Button> : null}
          {r.status === "DRAFT" ? (
            <div className="mt-3 flex gap-2">
              {r.order.open ? <Button asChild variant="secondary"><Link href={`/employee/orders/${r.order.id}/report?draft=${r.id}`}>Continue</Link></Button> : null}
              <ConfirmAction label="Delete draft" variant="ghost" danger title="Delete this draft?" description="It was never sent, so nothing else changes." path={`/api/production-reports/${r.id}`} method="DELETE" confirmLabel="Delete draft" success="Draft deleted" />
            </div>
          ) : null}
        </div>
      ))}
    </Card>
  );
}
