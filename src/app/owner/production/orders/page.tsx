import type { Metadata } from "next";
import { Factory } from "lucide-react";
import { AssignedTo } from "@/components/shared/assigned-to";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { Badge, PriorityBadge, StatusBadge, statusLabel } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ORDER_STATUSES } from "@/domain/order-state";
import { ownerPage } from "@/lib/auth/page";
import { formatDate } from "@/lib/dates";
import { activeEmployees } from "@/modules/employees/service";
import { listOrders, orderQuery } from "@/modules/production-orders/service";
import { productOptions } from "@/modules/products/service";

export const metadata: Metadata = { title: "Production monitoring" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const [result, employees, products] = await Promise.all([listOrders(actor, orderQuery.parse(params)), activeEmployees(actor), productOptions(actor)]);
  return (
    <>
      <PageHeader title="Production monitoring" description="Every order with its progress. Open one to see the full story." />
      <Card>
        <FilterBar
          values={params}
          filters={[
            { type: "date", name: "from", label: "From" }, { type: "date", name: "to", label: "To" },
            { type: "select", name: "employeeId", label: "Employee", options: employees.map((e) => ({ value: e.id, label: e.fullName })) },
            { type: "select", name: "productId", label: "Product", options: products.map((p) => ({ value: p.id, label: p.productName })) },
            { type: "select", name: "status", label: "Status", options: ORDER_STATUSES.map((s) => ({ value: s, label: statusLabel(s) })) },
          ]}
        />
        {result.rows.length === 0 ? <EmptyState icon={Factory} title="No orders found">Orders are created by a <TextLink href="/owner/production/plans">daily production plan</TextLink>.</EmptyState> : (
          <Table>
            <THead><tr><Th>Date</Th><Th>Product</Th><Th>Assigned to</Th><Th numeric>Target</Th><Th numeric>Good</Th><Th numeric>Rejected</Th><Th numeric>Remaining</Th><Th>Status</Th></tr></THead>
            <TBody>
              {result.rows.map((order) => (
                <tr key={order.id}>
                  <Td className="whitespace-nowrap">{formatDate(order.productionPlan.productionDate)}</Td>
                  <Td><TextLink href={`/owner/production/orders/${order.id}`}>{order.productNameSnapshot}</TextLink><p className="flex items-center gap-2 text-soft">{order.orderNumber}<PriorityBadge priority={order.priority} /></p></Td>
                  <Td><AssignedTo teams={order.teams} assignments={order.assignments} /></Td>
                  <Td numeric>{order.targetPackets}</Td><Td numeric className="font-medium">{order.completedGoodPackets}</Td><Td numeric>{order.rejectedPackets}</Td>
                  <Td numeric>{order.status === "COMPLETED" || order.status === "CANCELLED" ? "–" : order.remaining}</Td>
                  <Td><div className="flex flex-wrap gap-1.5"><StatusBadge status={order.status} />{order._count.reports > 0 ? <Badge tone="warn">{order._count.reports} to review</Badge> : null}</div></Td>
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
