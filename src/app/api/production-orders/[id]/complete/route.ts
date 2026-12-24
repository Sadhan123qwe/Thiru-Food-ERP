import { route } from "@/lib/http/route";
import { completeInput, completeOrder } from "@/modules/production-orders/service";

export const POST = route({ body: completeInput }, ({ actor, id, body }) => completeOrder(actor, id, body));
