import { route } from "@/lib/http/route";
import { discardRecipeDraft, getRecipe, recipeInput, updateRecipe } from "@/modules/recipes/service";

export const GET = route({}, ({ actor, id }) => getRecipe(actor, id));
export const PATCH = route({ body: recipeInput }, ({ actor, id, body }) => updateRecipe(actor, id, body));
export const DELETE = route({}, ({ actor, id }) => discardRecipeDraft(actor, id));
