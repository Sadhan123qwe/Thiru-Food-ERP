import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/forms/confirm-action";
import { Instructions } from "@/components/shared/instructions";
import { PageHeader } from "@/components/shared/page";
import { PrintButton } from "@/components/shared/print-button";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TBody, TFoot, THead, Table, Td, Th } from "@/components/ui/table";
import { sum } from "@/domain/decimal";
import { ownerPage } from "@/lib/auth/page";
import { formatDateTime } from "@/lib/dates";
import { formatNumber, formatQuantity } from "@/lib/format";
import { orNotFound } from "@/lib/page-data";
import { materialOptions } from "@/modules/raw-materials/service";
import { getRecipe } from "@/modules/recipes/service";
import { unitOptions } from "@/modules/units/options";
import { RecipeForm } from "../recipe-form";
import { recipeValues } from "../values";

export const metadata: Metadata = { title: "Recipe" };

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const recipe = await orNotFound(id, () => getRecipe(actor, id), notFound);
  const { product } = recipe;
  const header = { back: { href: `/owner/products/${product.id}`, label: product.productName }, badge: <StatusBadge status={recipe.status} /> };

  if (recipe.status === "DRAFT") {
    const [materials, units] = await Promise.all([materialOptions(actor), unitOptions()]);
    return (
      <>
        <PageHeader title={`${product.productName}, recipe version ${recipe.versionNumber}`} description="This draft can be edited freely. Once activated, it is fixed." {...header}>
          <ConfirmAction label="Discard draft" variant="danger-outline" danger title="Discard this draft?" description="The draft has never been used and is removed." path={`/api/recipes/${id}`} method="DELETE" confirmLabel="Discard draft" success="Draft discarded" redirect={`/owner/products/${product.id}`} />
        </PageHeader>
        <RecipeForm productId={product.id} recipeId={id} packet={{ size: product.packetSize.toString(), unitId: product.packetSizeUnitId }} materials={materials} units={units} initial={recipeValues(recipe)} />
      </>
    );
  }

  const kinds = [...new Set(recipe.ingredients.map((i) => i.rawMaterial.baseUnit.code))];
  return (
    <>
      <PageHeader title={`${product.productName}, recipe version ${recipe.versionNumber}`} description={`In use from ${formatDateTime(recipe.effectiveFrom)}. Created by ${recipe.createdBy.name}. Used in ${recipe._count.productionOrders} orders.`} {...header}>
        <PrintButton label="Print sheet" />
        <Button asChild><Link href={`/owner/recipes/new?productId=${product.id}&from=${id}`}>New version from this</Link></Button>
      </PageHeader>
      <div className="space-y-6">
        <Card>
          <CardHeader title="Ingredients for one packet" description={`Packet size ${formatNumber(product.packetSize)} ${product.packetSizeUnit.code}`} />
          <Table>
            <THead><tr><Th>Ingredient</Th><Th>Note</Th><Th numeric>Per packet</Th></tr></THead>
            <TBody>
              {recipe.ingredients.map((i) => (
                <tr key={i.id}><Td className="font-medium">{i.rawMaterial.materialName}</Td><Td>{i.preparationNotes ?? "–"}</Td><Td numeric>{formatNumber(i.quantityPerPacket)} {i.unit.code}</Td></tr>
              ))}
            </TBody>
            <TFoot>
              <tr><Td colSpan={2}>Total</Td><Td numeric>{kinds.map((code) => formatQuantity(sum(recipe.ingredients.filter((i) => i.rawMaterial.baseUnit.code === code).map((i) => i.quantityPerPacketBase)), code)).join(" + ")}</Td></tr>
              {recipe.yieldPerPacket ? <tr><Td colSpan={2}>Expected yield</Td><Td numeric>{formatNumber(recipe.yieldPerPacket)} {recipe.yieldUnit?.code}</Td></tr> : null}
            </TFoot>
          </Table>
        </Card>
        {recipe.preparationInstructions || recipe.mixingInstructions || recipe.packagingInstructions ? (
          <Card>
            <CardHeader title="Instructions" />
            <CardBody><Instructions items={[["Preparation", recipe.preparationInstructions], ["Mixing", recipe.mixingInstructions], ["Packing", recipe.packagingInstructions]]} /></CardBody>
          </Card>
        ) : null}
      </div>
    </>
  );
}
