import { route } from "@/lib/http/route";
import { getPurchase, purchaseInput, updatePurchase } from "@/modules/purchases/service";

export const GET = route({}, ({ actor, id }) => getPurchase(actor, id));
export const PATCH = route({ body: purchaseInput }, ({ actor, id, body }) => updatePurchase(actor, id, body));
