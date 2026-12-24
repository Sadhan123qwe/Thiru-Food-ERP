import { route } from "@/lib/http/route";
import { reasonInput, reopenOrder } from "@/modules/production-orders/service";

export const POST = route({ body: reasonInput }, ({ actor, id, body }) => reopenOrder(actor, id, body.reason));
