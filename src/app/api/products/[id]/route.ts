import { route } from "@/lib/http/route";
import { getProduct, updateProduct, updateProductInput } from "@/modules/products/service";

export const GET = route({}, ({ actor, id }) => getProduct(actor, id));
export const PATCH = route({ body: updateProductInput }, ({ actor, id, body }) => updateProduct(actor, id, body));
