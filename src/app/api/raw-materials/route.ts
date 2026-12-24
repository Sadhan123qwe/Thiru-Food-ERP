import { route } from "@/lib/http/route";
import { createMaterial, createMaterialInput, listMaterials, materialQuery } from "@/modules/raw-materials/service";

export const GET = route({ query: materialQuery }, ({ actor, query }) => listMaterials(actor, query));
export const POST = route({ body: createMaterialInput, status: 201 }, ({ actor, body }) => createMaterial(actor, body));
