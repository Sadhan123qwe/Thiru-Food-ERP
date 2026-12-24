import { route } from "@/lib/http/route";
import { z } from "zod";
import { myOrders } from "@/modules/employee-workspace/service";

const query = z.object({ scope: z.enum(["open", "done"]).catch("open") });

export const GET = route({ role: "ANY", query }, ({ actor, query: { scope } }) => myOrders(actor, scope));
