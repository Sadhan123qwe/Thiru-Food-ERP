import { route } from "@/lib/http/route";
import { cancelPurchase } from "@/modules/purchases/service";
import { reasonInput } from "@/modules/production-orders/service";

export const POST = route({ body: reasonInput }, ({ actor, id, body }) => cancelPurchase(actor, id, body.reason));
