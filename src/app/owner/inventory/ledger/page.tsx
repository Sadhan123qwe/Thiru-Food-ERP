import type { Metadata } from "next";
import { FilterBar } from "@/components/shared/filter-bar";
import { MaterialLedgerTable } from "@/components/shared/material-ledger-table";
import { EmptyState, PageHeader, Pagination, single, type SearchParams } from "@/components/shared/page";
import { movementLabel } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ownerPage } from "@/lib/auth/page";
import { MATERIAL_MOVEMENT_TYPES, ledgerQuery, materialLedger, materialOptions } from "@/modules/raw-materials/service";

export const metadata: Metadata = { title: "Stock ledger" };

export default async function LedgerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const [result, materials] = await Promise.all([materialLedger(actor, ledgerQuery.parse(params)), materialOptions(actor)]);
  return (
    <>
      <PageHeader title="Stock ledger" description="The permanent record of every raw-material movement. Corrections appear as reversals; nothing is ever deleted." />
      <Card>
        <FilterBar
          values={params}
          filters={[
            { type: "select", name: "materialId", label: "Material", options: materials.map((m) => ({ value: m.id, label: m.materialName })) },
            { type: "select", name: "type", label: "Movement", options: MATERIAL_MOVEMENT_TYPES.map((t) => ({ value: t, label: movementLabel(t) })) },
            { type: "date", name: "from", label: "From" }, { type: "date", name: "to", label: "To" },
          ]}
        />
        {result.rows.length ? <MaterialLedgerTable rows={result.rows} /> : <EmptyState title="No movements found" />}
        <Pagination {...result} params={params} />
      </Card>
    </>
  );
}
