import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { ownerPage } from "@/lib/auth/page";
import { REPORTS, type ReportSlug } from "@/modules/reports/definitions";

export const metadata: Metadata = { title: "Reports" };

const GROUPS: [string, ReportSlug[]][] = [
  ["Production", ["production", "production-orders", "employee-production", "product-production"]],
  ["Raw materials", ["inventory", "batches", "purchases", "reconciliation", "consumption", "wastage", "returns"]],
  ["Finished goods", ["finished-goods", "batch-trace", "sales-handovers"]],
];

export default async function ReportsPage() {
  await ownerPage();
  return (
    <>
      <PageHeader title="Reports" description="Filter any report by date and more, then print it or export it to CSV or Excel." />
      <div className="grid items-start gap-6 lg:grid-cols-3">
        {GROUPS.map(([heading, slugs]) => (
          <section key={heading}>
            <h2 className="mb-2 font-display text-2xl leading-tight text-brand">{heading}</h2>
            <Card className="divide-y overflow-hidden">
              {slugs.map((slug) => (
                <Link key={slug} href={`/owner/reports/${slug}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sunken">
                  <span><span className="block font-medium">{REPORTS[slug].title}</span><span className="text-sm text-soft">{REPORTS[slug].description}</span></span>
                  <ChevronRight className="size-4 shrink-0 text-soft" />
                </Link>
              ))}
            </Card>
          </section>
        ))}
      </div>
    </>
  );
}
