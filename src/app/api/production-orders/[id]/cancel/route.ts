import { route } from "@/lib/http/route";
import { cancelOrder, cancelOrderInput } from "@/modules/production-orders/service";

export const POST = route({ body: cancelOrderInput }, ({ actor, id, body }) => cancelOrder(actor, id, body));
