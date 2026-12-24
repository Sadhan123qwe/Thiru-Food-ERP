import { route } from "@/lib/http/route";
import { approveInput, approveReport } from "@/modules/production-reports/service";

export const POST = route({ body: approveInput }, ({ actor, id, body }) => approveReport(actor, id, body.notes));
