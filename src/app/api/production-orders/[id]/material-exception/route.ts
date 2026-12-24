import { route } from "@/lib/http/route";
import { authoriseMaterialException, reasonInput } from "@/modules/production-orders/service";

export const POST = route({ body: reasonInput }, ({ actor, id, body }) => authoriseMaterialException(actor, id, body.reason));
