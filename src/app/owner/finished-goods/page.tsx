import type { Metadata } from "next";
import Link from "next/link";
import { PackageCheck } from "lucide-react";
import { FilterBar } from "@/components/shared/filter-bar";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { finishedQuery, listFinishedGoods } from "@/modules/finished-goods/service";

export const metadata: Metadata = { title: "Finished stock" };

export default async function FinishedGoodsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const params = single(await searchParams);
  const result = await listFinishedGoods(actor, finishedQuery.parse(params));
  return (
    <>
      <PageHeader title="Finished stock" description="Packets become ready to sell when you approve the production report. Until then they wait here."><Button asChild><Link href="/owner/sales-handover/new">Hand over to sales</Link></Button></PageHeader>
      <Card>
        <FilterBar values={params} filters={[{ type: "search", name: "q", label: "Search", placeholder: "Product name" }]} />
        {result.rows.length === 0 ? <EmptyState icon={PackageCheck} title="No products found" /> : (
          <Table>
            <THead><tr><Th>Product</Th><Th numeric>Ready to sell</Th><Th numeric>Waiting for approval</Th><Th numeric>Produced</Th><Th numeric>Handed over</Th><Th numeric>Damaged or expired</Th></tr></THead>
            <TBody>
              {result.rows.map((row) => (
                <tr key={row.productId}>
                  <Td><TextLink href={`/owner/finished-goods/${row.productId}`}>{row.productName}</TextLink><p className="text-soft">{row.productCode}</p></Td>
                  <Td numeric className="text-base font-semibold">{row.available.toLocaleString("en-IN")}</Td><Td numeric className={row.held > 0 ? "font-semibold text-warn" : undefined}>{row.held.toLocaleString("en-IN")}</Td><Td numeric>{row.produced.toLocaleString("en-IN")}</Td><Td numeric>{row.handedOver.toLocaleString("en-IN")}</Td><Td numeric>{row.damaged.toLocaleString("en-IN")}</Td>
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
