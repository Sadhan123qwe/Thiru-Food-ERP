import { route } from "@/lib/http/route";
import { rejectInput, rejectReport } from "@/modules/production-reports/service";

export const POST = route({ body: rejectInput }, ({ actor, id, body }) => rejectReport(actor, id, body.reason));
