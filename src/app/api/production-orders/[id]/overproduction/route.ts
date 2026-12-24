import { route } from "@/lib/http/route";
import { authoriseOverproduction, overproductionInput } from "@/modules/production-orders/service";

export const POST = route({ body: overproductionInput }, ({ actor, id, body }) => authoriseOverproduction(actor, id, body));
