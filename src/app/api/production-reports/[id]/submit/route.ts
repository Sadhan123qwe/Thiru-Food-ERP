import { route } from "@/lib/http/route";
import { submitReport } from "@/modules/production-reports/service";

export const POST = route({ role: "ANY" }, ({ actor, id }) => submitReport(actor, id));
