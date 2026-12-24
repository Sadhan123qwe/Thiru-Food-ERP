import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileSpreadsheet, FileText } from "lucide-react";
import { FilterBar, type Filter } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, single, type SearchParams } from "@/components/shared/page";
import { PrintButton } from "@/components/shared/print-button";
import { StatusBadge, statusLabel } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TBody, TFoot, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { addDays, formatDate, today } from "@/lib/dates";
import { formatMoney, formatQuantity } from "@/lib/format";
import { listEmployees } from "@/modules/employees/service";
import { productOptions } from "@/modules/products/service";
import { materialOptions } from "@/modules/raw-materials/service";
import { reportDefinition, type Column } from "@/modules/reports/definitions";
import { reportQuery, runReport, type ReportRow } from "@/modules/reports/service";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  return { title: reportDefinition((await params).slug)?.title ?? "Report" };
}

function cell(column: Column, row: ReportRow) {
  const value = row[column.key];
  if (value === null || value === undefined || value === "") return "–";
  switch (column.type) {
    case "date": return formatDate(String(value));
    case "money": return formatMoney(value);
    case "quantity": return formatQuantity(value, String(row.unit ?? ""));
    case "percent": return `${value} %`;
    case "count": return Number(value).toLocaleString("en-IN");
    default: return column.key === "status" ? <StatusBadge status={String(value)} /> : value;
  }
}

/** Dates and document numbers such as ORD-2026-0001 stay on one line. */
const oneLine = (column: Column, row: ReportRow) => column.type === "date" || /^[A-Z]{2,5}-[\d-]+$/.test(String(row[column.key] ?? ""));

export default async function ReportPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const { slug } = await params;
  const definition = reportDefinition(slug);
  if (!definition) notFound();
  const search = single(await searchParams);
  // The last 30 days unless the owner chose something else.
  if (definition.filters.includes("dates") && !search.from && !search.to) Object.assign(search, { from: addDays(today(), -29), to: today() });

  const has = (name: string) => (definition.filters as string[]).includes(name);
  const [report, products, employees, materials] = await Promise.all([
    runReport(actor, slug, { ...reportQuery.parse(search), pageSize: 50 }),
    has("productId") ? productOptions(actor) : [], has("employeeId") ? listEmployees(actor, { pageSize: 100 }).then((r) => r.rows) : [], has("materialId") ? materialOptions(actor) : [],
  ]);
  const filters: Filter[] = [
    ...(has("dates") ? [{ type: "date", name: "from", label: "From" } as const, { type: "date", name: "to", label: "To" } as const] : []),
    ...(has("productId") ? [{ type: "select", name: "productId", label: "Product", options: products.map((p) => ({ value: p.id, label: p.productName })) } as const] : []),
    ...(has("employeeId") ? [{ type: "select", name: "employeeId", label: "Employee", options: employees.map((e) => ({ value: e.id, label: e.fullName })) } as const] : []),
    ...(has("materialId") ? [{ type: "select", name: "materialId", label: "Material", options: materials.map((m) => ({ value: m.id, label: m.materialName })) } as const] : []),
    ...(has("status") ? [{ type: "select", name: "status", label: "Status", options: (definition.statuses ?? []).map((s) => ({ value: s, label: statusLabel(s) })) } as const] : []),
  ];
  const exportHref = (format: string) => `/api/reports/${slug}?${new URLSearchParams({ ...search, format })}`;
  const numeric = (column: Column) => column.type !== "text" && column.type !== "date";

  return (
    <>
      <PageHeader title={definition.title} description={definition.description} back={{ href: "/owner/reports", label: "Reports" }}>
        <PrintButton />
        <Button asChild variant="secondary"><a href={exportHref("csv")} download><FileText /> CSV</a></Button>
        <Button asChild variant="secondary"><a href={exportHref("xlsx")} download><FileSpreadsheet /> Excel</a></Button>
      </PageHeader>
      {search.from || search.to ? <p className="mb-3 hidden print:block">{formatDate(search.from)} to {formatDate(search.to)}</p> : null}
      <Card>
        <FilterBar filters={filters} values={search} />
        {report.rows.length === 0 ? <EmptyState title="Nothing to show for these filters">Try a longer period or fewer filters.</EmptyState> : (
          <Table>
            <THead><tr>{report.columns.map((c) => <Th key={c.key} numeric={numeric(c)}>{c.label}</Th>)}</tr></THead>
            <TBody>{report.rows.map((row, i) => <tr key={i}>{report.columns.map((c) => <Td key={c.key} numeric={numeric(c)} className={oneLine(c, row) ? "whitespace-nowrap" : undefined}>{cell(c, row)}</Td>)}</tr>)}</TBody>
            {report.totals ? (
              <TFoot><tr>{report.columns.map((c, i) => <Td key={c.key} numeric={numeric(c)}>{c.total ? cell(c, report.totals!) : i === 0 ? "Total" : ""}</Td>)}</tr></TFoot>
            ) : null}
          </Table>
        )}
        <Pagination {...report} params={search} />
      </Card>
    </>
  );
}
