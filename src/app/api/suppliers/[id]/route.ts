import { route } from "@/lib/http/route";
import { getSupplier, supplierInput, updateSupplier } from "@/modules/suppliers/service";

export const GET = route({}, ({ actor, id }) => getSupplier(actor, id));
export const PATCH = route({ body: supplierInput }, ({ actor, id, body }) => updateSupplier(actor, id, body));
