import { route } from "@/lib/http/route";
import { getPlan, planInput, updatePlan } from "@/modules/production-plans/service";

export const GET = route({}, ({ actor, id }) => getPlan(actor, id));
export const PATCH = route({ body: planInput }, ({ actor, id, body }) => updatePlan(actor, id, body));
