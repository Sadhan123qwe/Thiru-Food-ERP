import type { Metadata } from "next";
import { Boxes } from "lucide-react";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, SortLink, TextLink, single, type SearchParams } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatQuantity } from "@/lib/format";
import { listMaterials, materialCategories, materialQuery } from "@/modules/raw-materials/service";
import { unitOptions } from "@/modules/units/options";
import { MaterialDialog } from "./material-dialogs";

export const metadata: Metadata = { title: "Raw materials" };

export default async function RawMaterialsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const [result, categories, units] = await Promise.all([listMaterials(actor, materialQuery.parse(params)), materialCategories(actor), unitOptions()]);
  return (
    <>
      <PageHeader title="Raw materials" description="Everything that goes into the products, with what is in the store now."><MaterialDialog units={units} /></PageHeader>
      <Card>
        <FilterBar
          values={params}
          keep={["sort", "dir"]}
          filters={[
            { type: "search", name: "q", label: "Search", placeholder: "Name or code" },
            { type: "select", name: "category", label: "Category", options: categories.map((c) => ({ value: c, label: c })) },
            { type: "select", name: "stock", label: "Stock level", options: [{ value: "LOW", label: "Low" }, { value: "OUT", label: "Out of stock" }, { value: "NORMAL", label: "Normal" }] },
            { type: "select", name: "status", label: "Status", options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }] },
          ]}
        />
        {result.rows.length === 0 ? (
          <EmptyState icon={Boxes} title="No raw materials found">Add each ingredient once. Stock then grows when you post a purchase.</EmptyState>
        ) : (
          <Table>
            <THead>
              <tr>
                <Th><SortLink column="name" defaultColumn="name" params={params}>Material</SortLink></Th><Th>Category</Th>
                <Th numeric><SortLink column="stock" defaultColumn="name" params={params}>In store</SortLink></Th><Th numeric>Low-stock level</Th><Th>Stock level</Th>
              </tr>
            </THead>
            <TBody>
              {result.rows.map((material) => (
                <tr key={material.id}>
                  <Td>
                    <TextLink href={`/owner/inventory/raw-materials/${material.id}`}>{material.materialName}</TextLink>
                    <p className="text-soft">{material.materialCode}{material.isActive ? "" : " · inactive"}</p>
                  </Td>
                  <Td>{material.category ?? "–"}</Td>
                  <Td numeric className="font-medium">{formatQuantity(material.stock, material.unitCode)}{material.expired.greaterThan(0) ? <p className="font-normal text-bad">{formatQuantity(material.expired, material.unitCode)} expired</p> : null}</Td>
                  <Td numeric>{material.minimum.greaterThan(0) ? formatQuantity(material.minimum, material.unitCode) : "–"}</Td>
                  <Td><StatusBadge status={material.level} /></Td>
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
