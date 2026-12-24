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
import { formatMoney } from "@/lib/format";
import { PURCHASE_STATUSES, listPurchases, purchaseQuery } from "@/modules/purchases/service";
import { activeSuppliers } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Purchases" };

export default async function PurchasesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const [result, suppliers] = await Promise.all([listPurchases(actor, purchaseQuery.parse(params)), activeSuppliers(actor)]);
  return (
    <>
      <PageHeader title="Purchases" description="Raw materials bought. Stock grows when a purchase is posted.">
        <Button asChild><Link href="/owner/purchases/new"><Plus /> Record purchase</Link></Button>
      </PageHeader>
      <Card>
        <FilterBar
          values={params}
          filters={[
            { type: "search", name: "q", label: "Search", placeholder: "Number, invoice or supplier" },
            { type: "select", name: "supplierId", label: "Supplier", options: suppliers.map((s) => ({ value: s.id, label: s.supplierName })) },
            { type: "select", name: "status", label: "Status", options: PURCHASE_STATUSES.map((s) => ({ value: s, label: statusLabel(s) })) },
            { type: "date", name: "from", label: "From" }, { type: "date", name: "to", label: "To" },
          ]}
        />
        {result.rows.length === 0 ? (
          <EmptyState icon={Truck} title="No purchases found">Record a purchase to bring raw materials into the store.</EmptyState>
        ) : (
          <Table>
            <THead><tr><Th>Purchase</Th><Th>Date</Th><Th>Supplier</Th><Th>Invoice</Th><Th numeric>Materials</Th><Th numeric>Total</Th><Th>Status</Th></tr></THead>
            <TBody>
              {result.rows.map((purchase) => (
                <tr key={purchase.id}>
                  <Td><TextLink href={`/owner/purchases/${purchase.id}`}>{purchase.purchaseNumber}</TextLink></Td>
                  <Td className="whitespace-nowrap">{formatDate(purchase.purchaseDate)}</Td>
                  <Td>{purchase.supplier.supplierName}</Td>
                  <Td>{purchase.invoiceNumber ?? "–"}</Td>
                  <Td numeric>{purchase._count.items}</Td>
                  <Td numeric>{formatMoney(purchase.totalAmount)}</Td>
                  <Td><StatusBadge status={purchase.status} /></Td>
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
