import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Truck } from "lucide-react";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { StatusBadge, statusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDate } from "@/lib/dates";
import { HANDOVER_STATUSES, handoverQuery, listHandovers } from "@/modules/sales-handover/service";

export const metadata: Metadata = { title: "Sales handover" };

export default async function HandoversPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const result = await listHandovers(actor, handoverQuery.parse(params));
  return (
    <>
      <PageHeader title="Sales handover" description="Finished packets given to sales. Stock goes down when a handover is confirmed."><Button asChild><Link href="/owner/sales-handover/new"><Plus /> New handover</Link></Button></PageHeader>
      <Card>
        <FilterBar values={params} filters={[
          { type: "search", name: "q", label: "Search", placeholder: "Number or receiver" }, { type: "select", name: "status", label: "Status", options: HANDOVER_STATUSES.map((s) => ({ value: s, label: statusLabel(s) })) },
          { type: "date", name: "from", label: "From" }, { type: "date", name: "to", label: "To" },
        ]} />
        {result.rows.length === 0 ? <EmptyState icon={Truck} title="No handovers found">Hand over finished packets to sales and keep a record of who received them.</EmptyState> : (
          <Table>
            <THead><tr><Th>Handover</Th><Th>Date</Th><Th>Received by</Th><Th numeric>Products</Th><Th numeric>Packets</Th><Th>Status</Th></tr></THead>
            <TBody>
              {result.rows.map((h) => (
                <tr key={h.id}><Td><TextLink href={`/owner/sales-handover/${h.id}`}>{h.handoverNumber}</TextLink></Td><Td className="whitespace-nowrap">{formatDate(h.handoverDate)}</Td><Td>{h.receivedBy}</Td><Td numeric>{h.items.length}</Td><Td numeric>{h.items.reduce((n, i) => n + i.quantityPackets, 0).toLocaleString("en-IN")}</Td><Td><StatusBadge status={h.status} /></Td></tr>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination {...result} params={params} />
      </Card>
    </>
  );
}
