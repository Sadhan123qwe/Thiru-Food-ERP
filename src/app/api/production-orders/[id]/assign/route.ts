import { route } from "@/lib/http/route";
import { assignEmployees, assignInput } from "@/modules/production-orders/service";

export const POST = route({ body: assignInput }, ({ actor, id, body }) => assignEmployees(actor, id, body));
