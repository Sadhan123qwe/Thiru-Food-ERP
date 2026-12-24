import ExcelJS from "exceljs";
import type { Column } from "./definitions";
import type { ReportResult, ReportRow } from "./service";

/** Quantities are exported as plain numbers in the base unit, with the unit in its own column. */
function layout(report: ReportResult): { label: string; type: Column["type"]; value: (row: ReportRow) => string | number | null }[] {
  return report.columns.flatMap((column) => {
    const numeric = column.type !== "text" && column.type !== "date";
    const main = {
      label: column.label,
      type: column.type,
      value: (row: ReportRow) => {
        const value = row[column.key] ?? null;
        return numeric && value !== null ? Number(value) : value;
      },
    };
    const last = report.columns.findLast((c) => c.type === "quantity");
    return column === last ? [main, { label: "Unit", type: "text" as const, value: (row: ReportRow) => row.unit ?? null }] : [main];
  });
}

/** A leading = + - @ would be run as a formula by spreadsheet programs. */
export function safeText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvCell(value: string | number | null): string {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  const text = safeText(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function toCsv(report: ReportResult): string {
  const columns = layout(report);
  const lines = [
    columns.map((column) => csvCell(column.label)).join(","),
    ...report.rows.map((row) => columns.map((column) => csvCell(column.value(row))).join(",")),
  ];
  // The byte-order mark makes Excel read Tamil and other non-Latin text correctly.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export async function toXlsx(report: ReportResult): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(report.title.slice(0, 31), { views: [{ state: "frozen", ySplit: 1 }] });
  const columns = layout(report);
  sheet.columns = columns.map((column) => ({
    header: column.label,
    width: Math.max(12, column.label.length + 4, column.type === "text" ? 20 : 0),
    style: column.type === "money" ? { numFmt: "#,##0.00" } : column.type === "date" ? { numFmt: "dd-mmm-yyyy" } : {},
  }));
  sheet.getRow(1).font = { bold: true };
  for (const row of report.rows) {
    sheet.addRow(
      columns.map((column) => {
        const value = column.value(row);
        return column.type === "date" && typeof value === "string" ? new Date(`${value}T00:00:00Z`) : value;
      }),
    );
  }
  const bytes = await workbook.xlsx.writeBuffer();
  return bytes as unknown as ArrayBuffer;
}
