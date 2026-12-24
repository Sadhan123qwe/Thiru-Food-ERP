import { route } from "@/lib/http/route";
import { activateRecipe } from "@/modules/recipes/service";

export const POST = route({}, ({ actor, id }) => activateRecipe(actor, id));
