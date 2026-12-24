import type { Metadata } from "next";
import { z } from "zod";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, single, type SearchParams } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDateTime } from "@/lib/dates";
import { dateFilter, pageQuery } from "@/lib/validation";
import { listAudit } from "@/modules/audit/service";

export const metadata: Metadata = { title: "Audit log" };

const AREAS: Record<string, string> = {
  ProductionOrder: "Production orders", ProductionPlan: "Production plans", Purchase: "Purchases", RawMaterial: "Raw materials", Product: "Products", RecipeVersion: "Recipes",
  SalesHandover: "Sales handovers", Employee: "Employees", ProductionTeam: "Teams", MaterialBatch: "Material batches", Supplier: "Suppliers", User: "Sign-ins", MeasurementUnit: "Units", AppSetting: "Settings",
};
const query = z.object({ ...pageQuery, from: dateFilter, to: dateFilter, entityType: z.string().max(40).optional() });
const readable = (action: string) => action.charAt(0) + action.slice(1).toLowerCase().replaceAll("_", " ");

export default async function AuditLogPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const result = await listAudit(actor, { ...query.parse(params), pageSize: 30 });
  return (
    <>
      <PageHeader title="Audit log" description="Who changed what, and when. Entries cannot be edited or deleted." back={{ href: "/owner/settings", label: "Settings" }} />
      <Card>
        <FilterBar values={params} filters={[{ type: "select", name: "entityType", label: "Area", options: Object.entries(AREAS).map(([value, label]) => ({ value, label })) }, { type: "date", name: "from", label: "From" }, { type: "date", name: "to", label: "To" }]} />
        {result.rows.length === 0 ? <EmptyState title="No entries found" /> : (
          <Table>
            <THead><tr><Th>When</Th><Th>Who</Th><Th>Area</Th><Th>What</Th><Th>Details</Th></tr></THead>
            <TBody>
              {result.rows.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <Td className="whitespace-nowrap">{formatDateTime(entry.createdAt)}</Td><Td>{entry.user?.name ?? "System"}</Td><Td>{AREAS[entry.entityType] ?? entry.entityType}</Td><Td>{readable(entry.action)}</Td>
                  <Td>{entry.oldValues || entry.newValues ? (
                    <details><summary className="text-brand">Show</summary>
                      {([["Before", entry.oldValues], ["After", entry.newValues]] as const).map(([label, values]) => values ? <div key={label} className="mt-2"><p className="text-soft">{label}</p><pre className="max-w-md overflow-x-auto rounded-control bg-sunken p-2 text-xs">{JSON.stringify(values, null, 2)}</pre></div> : null)}
                    </details>
                  ) : "–"}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
        )}
        <Pagination {...result} params={params} />
      </Card>
    </>
  );
}
