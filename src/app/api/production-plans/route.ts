import { route } from "@/lib/http/route";
import { createPlan, createPlanInput, listPlans, planQuery } from "@/modules/production-plans/service";

export const GET = route({ query: planQuery }, ({ actor, query }) => listPlans(actor, query));
export const POST = route({ body: createPlanInput, status: 201 }, ({ actor, body }) => createPlan(actor, body));
