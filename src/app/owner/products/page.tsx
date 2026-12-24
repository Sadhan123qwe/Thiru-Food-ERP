import type { Metadata } from "next";
import { PackageCheck } from "lucide-react";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatMoney, formatNumber } from "@/lib/format";
import { listProducts, productQuery } from "@/modules/products/service";
import { unitOptions } from "@/modules/units/options";
import { ProductDialog } from "./product-dialog";

export const metadata: Metadata = { title: "Products" };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const [result, units] = await Promise.all([listProducts(actor, productQuery.parse(params)), unitOptions()]);
  return (
    <>
      <PageHeader title="Products" description="The mixes you make. Each one needs an active recipe before it can be planned."><ProductDialog units={units} /></PageHeader>
      <Card>
        <FilterBar
          values={params}
          filters={[
            { type: "search", name: "q", label: "Search", placeholder: "Name, code or category" },
            { type: "select", name: "status", label: "Status", options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }] },
          ]}
        />
        {result.rows.length === 0 ? (
          <EmptyState icon={PackageCheck} title="No products found">Add your first mix, then write its recipe.</EmptyState>
        ) : (
          <Table>
            <THead><tr><Th>Product</Th><Th>Category</Th><Th numeric>Packet size</Th><Th numeric>Selling price</Th><Th>Recipe</Th><Th numeric>Finished stock</Th><Th>Status</Th></tr></THead>
            <TBody>
              {result.rows.map((product) => (
                <tr key={product.id}>
                  <Td><TextLink href={`/owner/products/${product.id}`}>{product.productName}</TextLink><p className="text-soft">{product.productCode}</p></Td>
                  <Td>{product.category ?? "–"}</Td>
                  <Td numeric>{formatNumber(product.packetSize)} {product.packetSizeUnit.code}</Td>
                  <Td numeric>{formatMoney(product.sellingPrice)}</Td>
                  <Td>{product.recipeVersions[0] ? `Version ${product.recipeVersions[0].versionNumber}` : <Badge tone="warn">No active recipe</Badge>}</Td>
                  <Td numeric>{(product.finishedGoodsBalance?.availablePackets ?? 0).toLocaleString("en-IN")}</Td>
                  <Td><StatusBadge status={product.status} /></Td>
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
