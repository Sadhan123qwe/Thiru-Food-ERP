import { route } from "@/lib/http/route";
import { cancelHandover } from "@/modules/sales-handover/service";
import { reasonInput } from "@/modules/production-orders/service";

export const POST = route({ body: reasonInput }, ({ actor, id, body }) => cancelHandover(actor, id, body.reason));
