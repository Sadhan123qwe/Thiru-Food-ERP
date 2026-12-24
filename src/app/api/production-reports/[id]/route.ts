import { route } from "@/lib/http/route";
import { discardReport, reportInput, updateReport } from "@/modules/production-reports/service";

export const PATCH = route({ role: "ANY", body: reportInput }, ({ actor, id, body }) => updateReport(actor, id, body));
export const DELETE = route({ role: "ANY" }, ({ actor, id }) => discardReport(actor, id));
