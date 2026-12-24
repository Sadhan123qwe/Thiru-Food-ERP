import type { Metadata } from "next";
import { UtensilsCrossed } from "lucide-react";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { StatusBadge, statusLabel } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDateTime } from "@/lib/dates";
import { RECIPE_STATUSES, listRecipes, recipeQuery } from "@/modules/recipes/service";

export const metadata: Metadata = { title: "Recipes" };

export default async function RecipesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const result = await listRecipes(actor, recipeQuery.parse(params));
  return (
    <>
      <PageHeader title="Recipes" description="All recipe versions. To start a new one, open the product." />
      <Card>
        <FilterBar
          values={params}
          filters={[
            { type: "search", name: "q", label: "Search", placeholder: "Product name" },
            { type: "select", name: "status", label: "Status", options: RECIPE_STATUSES.map((s) => ({ value: s, label: statusLabel(s) })) },
          ]}
        />
        {result.rows.length === 0 ? (
          <EmptyState icon={UtensilsCrossed} title="No recipes found">Open a <TextLink href="/owner/products">product</TextLink> to create its recipe.</EmptyState>
        ) : (
          <Table>
            <THead><tr><Th>Product</Th><Th>Version</Th><Th numeric>Ingredients</Th><Th numeric>Used in orders</Th><Th>In use from</Th><Th>Status</Th></tr></THead>
            <TBody>
              {result.rows.map((r) => (
                <tr key={r.id}>
                  <Td><TextLink href={`/owner/products/${r.product.id}`}>{r.product.productName}</TextLink></Td>
                  <Td><TextLink href={`/owner/recipes/${r.id}`}>Version {r.versionNumber}</TextLink></Td>
                  <Td numeric>{r._count.ingredients}</Td><Td numeric>{r._count.productionOrders}</Td><Td>{formatDateTime(r.effectiveFrom)}</Td><Td><StatusBadge status={r.status} /></Td>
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
