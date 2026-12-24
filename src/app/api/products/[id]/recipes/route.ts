import { route } from "@/lib/http/route";
import { createRecipe, listProductRecipes, recipeInput } from "@/modules/recipes/service";

export const GET = route({}, ({ actor, id }) => listProductRecipes(actor, id));
export const POST = route({ body: recipeInput, status: 201 }, ({ actor, id, body }) => createRecipe(actor, id, body));
