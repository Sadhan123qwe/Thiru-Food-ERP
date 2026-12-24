import { route } from "@/lib/http/route";
import { today } from "@/lib/dates";
import { toCsv, toXlsx } from "@/modules/reports/export";
import { reportQuery, runReport } from "@/modules/reports/service";

export const GET = route({ query: reportQuery }, async ({ actor, query, params }) => {
  const slug = String(params.slug);
  if (query.format === "json") return runReport(actor, slug, query);

  const report = await runReport(actor, slug, query, true);
  const isCsv = query.format === "csv";
  return new Response(isCsv ? toCsv(report) : await toXlsx(report), {
    headers: {
      "Content-Type": isCsv ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${report.slug}-${today()}.${query.format}"`,
      "Cache-Control": "no-store",
    },
  });
});
