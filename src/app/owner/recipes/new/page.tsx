import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState, PageHeader, TextLink, single, type SearchParams } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { ownerPage } from "@/lib/auth/page";
import { orNotFound } from "@/lib/page-data";
import { getProduct } from "@/modules/products/service";
import { materialOptions } from "@/modules/raw-materials/service";
import { getRecipe } from "@/modules/recipes/service";
import { unitOptions } from "@/modules/units/options";
import { RecipeForm } from "../recipe-form";
import { recipeValues } from "../values";

export const metadata: Metadata = { title: "New recipe" };

export default async function NewRecipePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const { productId = "", from } = single(await searchParams);
  const product = await orNotFound(productId, () => getProduct(actor, productId), notFound);
  const [materials, units, source] = await Promise.all([
    materialOptions(actor), unitOptions(), from ? orNotFound(from, () => getRecipe(actor, from), notFound) : null,
  ]);
  return (
    <>
      <PageHeader
        title={source ? "New recipe version" : "New recipe"}
        description={source ? `${product.productName}, starting from version ${source.versionNumber}. Existing orders are not affected.` : product.productName}
        back={{ href: `/owner/products/${productId}`, label: product.productName }}
      />
      {materials.length ? (
        <RecipeForm productId={productId} packet={{ size: product.packetSize.toString(), unitId: product.packetSizeUnitId }} materials={materials} units={units} initial={source ? recipeValues(source) : undefined} />
      ) : (
        <Card><EmptyState title="Add raw materials first">A recipe is built from your <TextLink href="/owner/inventory/raw-materials">raw materials</TextLink>.</EmptyState></Card>
      )}
    </>
  );
}
