import { route } from "@/lib/http/route";
import { myOrder } from "@/modules/employee-workspace/service";

export const GET = route({ role: "ANY" }, ({ actor, id }) => myOrder(actor, id));
