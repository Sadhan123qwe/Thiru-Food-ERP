import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { StatusBadge, statusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDate } from "@/lib/dates";
import { PLAN_STATUSES, listPlans, planQuery } from "@/modules/production-plans/service";

export const metadata: Metadata = { title: "Daily production plan" };

export default async function PlansPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const result = await listPlans(actor, planQuery.parse(params));
  return (
    <>
      <PageHeader title="Daily production plan" description="What is made on which day. Activating a plan releases its orders for material issue.">
        <Button asChild><Link href="/owner/production/plans/new"><Plus /> New plan</Link></Button>
      </PageHeader>
      <Card>
        <FilterBar
          values={params}
          filters={[
            { type: "date", name: "from", label: "From" }, { type: "date", name: "to", label: "To" },
            { type: "select", name: "status", label: "Status", options: PLAN_STATUSES.map((s) => ({ value: s, label: statusLabel(s) })) },
          ]}
        />
        {result.rows.length === 0 ? (
          <EmptyState icon={ClipboardList} title="No plans found">Pick a date, add the products and the number of packets. The ingredients are calculated for you.</EmptyState>
        ) : (
          <Table>
            <THead><tr><Th>Date</Th><Th>Plan</Th><Th>Products</Th><Th numeric>Good / target</Th><Th>Status</Th></tr></THead>
            <TBody>
              {result.rows.map((plan) => (
                <tr key={plan.id}>
                  <Td className="whitespace-nowrap">{formatDate(plan.productionDate)}</Td>
                  <Td><TextLink href={`/owner/production/plans/${plan.id}`}>{plan.planNumber}</TextLink>{plan.title ? <p className="text-soft">{plan.title}</p> : null}</Td>
                  <Td>{[...new Set(plan.orders.map((o) => o.productNameSnapshot))].join(", ") || "–"}</Td>
                  <Td numeric>{plan.orders.reduce((n, o) => n + o.completedGoodPackets, 0)} / {plan.orders.reduce((n, o) => n + o.targetPackets, 0)}</Td>
                  <Td><StatusBadge status={plan.status} /></Td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination {...result} params={params} />
      </Card>
    </>
  );
}
