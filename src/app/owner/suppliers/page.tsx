import type { Metadata } from "next";
import { Truck } from "lucide-react";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { listSuppliers, supplierQuery } from "@/modules/suppliers/service";
import { SupplierDialog } from "./supplier-dialog";

export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const result = await listSuppliers(actor, supplierQuery.parse(params));
  return (
    <>
      <PageHeader title="Suppliers" description="Where raw materials are bought."><SupplierDialog /></PageHeader>
      <Card>
        <FilterBar values={params} filters={[{ type: "search", name: "q", label: "Search", placeholder: "Name, contact or phone" }]} />
        {result.rows.length === 0 ? (
          <EmptyState icon={Truck} title="No suppliers found">Add the shops and mills you buy from. Every purchase names its supplier.</EmptyState>
        ) : (
          <Table>
            <THead><tr><Th>Supplier</Th><Th>Contact</Th><Th>Phone</Th><Th numeric>Purchases</Th><Th>Status</Th><Th><span className="sr-only">Actions</span></Th></tr></THead>
            <TBody>
              {result.rows.map(({ _count, ...supplier }) => (
                <tr key={supplier.id}>
                  <Td><p className="font-medium">{supplier.supplierName}</p>{supplier.address ? <p className="text-soft">{supplier.address}</p> : null}</Td>
                  <Td>{supplier.contactPerson ?? "–"}</Td>
                  <Td>{supplier.phone ?? "–"}</Td>
                  <Td numeric><TextLink href={`/owner/purchases?supplierId=${supplier.id}`}>{_count.purchases}</TextLink></Td>
                  <Td><StatusBadge status={supplier.isActive ? "ACTIVE" : "INACTIVE"} /></Td>
                  <Td className="text-right">
                    <SupplierDialog supplier={{ id: supplier.id, supplierName: supplier.supplierName, contactPerson: supplier.contactPerson, phone: supplier.phone, email: supplier.email, address: supplier.address, notes: supplier.notes, isActive: supplier.isActive }} />
                  </Td>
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
