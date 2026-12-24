import { route } from "@/lib/http/route";
import { startProduction } from "@/modules/production-orders/service";

export const POST = route({ role: "ANY" }, ({ actor, id }) => startProduction(actor, id));
