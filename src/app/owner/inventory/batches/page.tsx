import type { Metadata } from "next";
import { Layers } from "lucide-react";
import { BatchTable } from "@/components/shared/batch-table";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, single, type SearchParams } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { ownerPage } from "@/lib/auth/page";
import { batchQuery, listBatches } from "@/modules/material-batches/service";
import { materialOptions } from "@/modules/raw-materials/service";

export const metadata: Metadata = { title: "Raw material batches" };

export default async function BatchesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const [result, materials] = await Promise.all([listBatches(actor, batchQuery.parse(params)), materialOptions(actor)]);
  return (
    <>
      <PageHeader title="Raw material batches" description="Every purchase of a material is kept apart, with its own quantity, price and expiry date. The batch that expires first is used first." />
      <Card>
        <FilterBar
          values={params}
          filters={[
            { type: "search", name: "q", label: "Search", placeholder: "Batch, material or purchase" },
            { type: "select", name: "materialId", label: "Material", options: materials.map((m) => ({ value: m.id, label: m.materialName })) },
            { type: "select", name: "view", label: "Show", options: [{ value: "IN_STOCK", label: "In stock" }, { value: "SOON", label: "Expires soon" }, { value: "EXPIRED", label: "Expired" }, { value: "USED_UP", label: "Used up" }] },
          ]}
        />
        {result.rows.length ? <BatchTable rows={result.rows} /> : <EmptyState icon={Layers} title="No batches found">A batch is created when you post a purchase or add opening stock.</EmptyState>}
        <Pagination {...result} params={params} />
      </Card>
    </>
  );
}
