import type { getRecipe } from "@/modules/recipes/service";
import type { RecipeValues } from "./recipe-form";

export function recipeValues(recipe: Awaited<ReturnType<typeof getRecipe>>): RecipeValues {
  return {
    preparationInstructions: recipe.preparationInstructions ?? "",
    mixingInstructions: recipe.mixingInstructions ?? "",
    packagingInstructions: recipe.packagingInstructions ?? "",
    yieldPerPacket: recipe.yieldPerPacket?.toString() ?? "",
    yieldUnitId: recipe.yieldUnitId ?? "",
    ingredients: recipe.ingredients.map((i) => ({
      rawMaterialId: i.rawMaterialId, quantityPerPacket: i.quantityPerPacket.toString(), unitId: i.unitId, preparationNotes: i.preparationNotes ?? "",
    })),
  };
}
