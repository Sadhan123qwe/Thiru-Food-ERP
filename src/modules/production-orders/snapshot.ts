import { invalid } from "@/domain/errors";
import { requiredQuantity } from "@/domain/requirements";
import type { Db } from "@/lib/db";

/** Reads the active recipe and freezes everything an order needs from it. */
export async function snapshotProduct(client: Db, productId: string, targetPackets: number) {
  const product = await client.product.findUnique({
    where: { id: productId },
    include: {
      packetSizeUnit: true,
      recipeVersions: {
        where: { status: "ACTIVE" },
        include: { ingredients: { orderBy: { sequence: "asc" }, include: { rawMaterial: { include: { baseUnit: true } } } } },
      },
    },
  });
  if (!product) throw invalid("UNKNOWN_PRODUCT", "A selected product does not exist.");
  if (product.status !== "ACTIVE") throw invalid("PRODUCT_INACTIVE", `${product.productName} is not active.`);
  const recipe = product.recipeVersions[0];
  if (!recipe) throw invalid("NO_ACTIVE_RECIPE", `${product.productName} has no active recipe. Activate one first.`);
  return {
    productId,
    recipeVersionId: recipe.id,
    productNameSnapshot: product.productName,
    packetSizeSnapshot: product.packetSize,
    packetUnitCodeSnapshot: product.packetSizeUnit.code,
    targetPackets,
    ingredients: recipe.ingredients.map((ingredient) => ({
      rawMaterialId: ingredient.rawMaterialId,
      recipeQuantityPerPacketBase: ingredient.quantityPerPacketBase,
      totalRequiredBase: requiredQuantity(ingredient.quantityPerPacketBase, targetPackets).toFixed(4),
      materialNameSnapshot: ingredient.rawMaterial.materialName,
      unitCodeSnapshot: ingredient.rawMaterial.baseUnit.code,
      preparationNotes: ingredient.preparationNotes,
      sequence: ingredient.sequence,
    })),
  };
}
