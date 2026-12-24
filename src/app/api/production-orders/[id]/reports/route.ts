import { route } from "@/lib/http/route";
import { createReport, createReportInput, listOrderReports } from "@/modules/production-reports/service";

export const GET = route({ role: "ANY" }, ({ actor, id }) => listOrderReports(actor, id));
export const POST = route({ role: "ANY", body: createReportInput, status: 201 }, ({ actor, id, body }) => createReport(actor, id, body));
