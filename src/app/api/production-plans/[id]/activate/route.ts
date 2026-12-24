import { route } from "@/lib/http/route";
import { activatePlan, activatePlanInput } from "@/modules/production-plans/service";

export const POST = route({ body: activatePlanInput }, ({ actor, id, body }) => activatePlan(actor, id, body.shortageOverrideReason));
