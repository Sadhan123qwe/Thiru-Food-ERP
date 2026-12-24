import { route } from "@/lib/http/route";
import { getRecipe } from "@/modules/recipes/service";

export const GET = route({}, ({ actor, id }) => getRecipe(actor, id));
