import { route } from "@/lib/http/route";
import { getOrder } from "@/modules/production-orders/service";

export const GET = route({}, async ({ actor, id }) => (await getOrder(actor, id)).materials);
