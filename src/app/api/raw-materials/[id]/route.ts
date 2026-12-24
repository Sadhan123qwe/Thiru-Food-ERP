import { route } from "@/lib/http/route";
import { getMaterial, updateMaterial, updateMaterialInput } from "@/modules/raw-materials/service";

export const GET = route({}, ({ actor, id }) => getMaterial(actor, id));
export const PATCH = route({ body: updateMaterialInput }, ({ actor, id, body }) => updateMaterial(actor, id, body));
