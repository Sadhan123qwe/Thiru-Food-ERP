import type { Metadata } from "next";
import { ShoppingBasket } from "lucide-react";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { PriorityBadge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDate } from "@/lib/dates";
import { listOrders, orderQuery } from "@/modules/production-orders/service";

export const metadata: Metadata = { title: "Material allocation" };

export default async function AllocationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const result = await listOrders(actor, orderQuery.parse({ ...params, view: "issue" }));
  return (
    <>
      <PageHeader title="Material allocation" description="Choose an order to hand its ingredients over from the store to production." />
      <Card>
        {result.rows.length === 0 ? <EmptyState icon={ShoppingBasket} title="No open orders">Orders appear here when a <TextLink href="/owner/production/plans">plan</TextLink> is activated.</EmptyState> : (
          <Table>
            <THead><tr><Th>Order</Th><Th>Date</Th><Th numeric>Target</Th><Th>Employees</Th><Th>Status</Th></tr></THead>
            <TBody>
              {result.rows.map((order) => (
                <tr key={order.id}>
                  <Td><TextLink href={`/owner/production/allocation/${order.id}`}>{order.productNameSnapshot}</TextLink><p className="flex items-center gap-2 text-soft">{order.orderNumber}<PriorityBadge priority={order.priority} /></p></Td>
                  <Td className="whitespace-nowrap">{formatDate(order.productionPlan.productionDate)}</Td><Td numeric>{order.targetPackets}</Td>
                  <Td>{order.assignments.map((a) => a.employee.fullName).join(", ") || "Nobody yet"}</Td>
                  <Td><StatusBadge status={order.status} label={order.status === "PLANNED" ? "Waiting for material" : undefined} /></Td>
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
