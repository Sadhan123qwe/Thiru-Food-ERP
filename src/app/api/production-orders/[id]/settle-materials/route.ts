import { route } from "@/lib/http/route";
import { settleHeldMaterial, settleInput } from "@/modules/production-orders/service";

export const POST = route({ body: settleInput }, ({ actor, id, body }) => settleHeldMaterial(actor, id, body));
