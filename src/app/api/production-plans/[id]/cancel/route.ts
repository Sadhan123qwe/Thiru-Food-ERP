import { route } from "@/lib/http/route";
import { cancelPlan } from "@/modules/production-plans/service";
import { reasonInput } from "@/modules/production-orders/service";

export const POST = route({ body: reasonInput }, ({ actor, id, body }) => cancelPlan(actor, id, body.reason));
