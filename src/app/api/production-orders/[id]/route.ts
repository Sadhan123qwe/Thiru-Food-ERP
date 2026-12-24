import { route } from "@/lib/http/route";
import { getOrder, updateOrder, updateOrderInput } from "@/modules/production-orders/service";

export const GET = route({}, ({ actor, id }) => getOrder(actor, id));
export const PATCH = route({ body: updateOrderInput }, ({ actor, id, body }) => updateOrder(actor, id, body));
