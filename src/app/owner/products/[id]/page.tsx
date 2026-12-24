import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus, UtensilsCrossed } from "lucide-react";
import { EmptyState, PageHeader, TextLink } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, Details } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { ownerPage } from "@/lib/auth/page";
import { formatDateTime } from "@/lib/dates";
import { formatMoney, formatNumber } from "@/lib/format";
import { orNotFound } from "@/lib/page-data";
import { getProduct } from "@/modules/products/service";
import { listProductRecipes } from "@/modules/recipes/service";
import { unitOptions } from "@/modules/units/options";
import { ProductDialog } from "../product-dialog";

export const metadata: Metadata = { title: "Product" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const product = await orNotFound(id, () => getProduct(actor, id), notFound);
  const [recipes, units] = await Promise.all([listProductRecipes(actor, id), unitOptions()]);
  const active = recipes.find((r) => r.status === "ACTIVE");
  const source = active ?? recipes[0];
  return (
    <>
      <PageHeader title={product.productName} description={product.description} back={{ href: "/owner/products", label: "Products" }} badge={<StatusBadge status={product.status} />}>
        <ProductDialog
          units={units}
          product={{
            id, productCode: product.productCode, productName: product.productName, category: product.category, description: product.description,
            packetSize: product.packetSize.toString(), packetSizeUnitId: product.packetSizeUnitId, sellingPrice: product.sellingPrice?.toString() ?? null, status: product.status,
          }}
        />
        <Button asChild><Link href={`/owner/recipes/new?productId=${id}${source ? `&from=${source.id}` : ""}`}><Plus /> {source ? "New recipe version" : "Create recipe"}</Link></Button>
      </PageHeader>
      <div className="space-y-6">
        <Card>
          <CardBody className="pt-5">
            <Details
              items={[
                ["Finished stock", <TextLink key="f" href={`/owner/finished-goods/${id}`}>{(product.finishedGoodsBalance?.availablePackets ?? 0).toLocaleString("en-IN")} packets</TextLink>],
                ["Packet size", `${formatNumber(product.packetSize)} ${product.packetSizeUnit.code}`], ["Selling price", formatMoney(product.sellingPrice)], ["Code", product.productCode],
              ]}
            />
          </CardBody>
        </Card>
        {active ? (
          <Card>
            <CardHeader title={`Current recipe, version ${active.versionNumber}`} description={`In use since ${formatDateTime(active.effectiveFrom)}`}>
              <Button asChild variant="secondary" size="sm"><Link href={`/owner/recipes/${active.id}`}>Open ingredient sheet</Link></Button>
            </CardHeader>
            <Table>
              <THead><tr><Th>Ingredient</Th><Th numeric>Per packet</Th></tr></THead>
              <TBody>{active.ingredients.map((i) => <tr key={i.id}><Td>{i.rawMaterial.materialName}</Td><Td numeric>{formatNumber(i.quantityPerPacket)} {i.unit.code}</Td></tr>)}</TBody>
            </Table>
          </Card>
        ) : null}
        <Card>
          <CardHeader title="Recipe versions" description="Orders always keep the version they were planned with." />
          {recipes.length === 0 ? (
            <EmptyState icon={UtensilsCrossed} title="No recipe yet">Create a recipe with the quantity of each ingredient for one packet.</EmptyState>
          ) : (
            <Table>
              <THead><tr><Th>Version</Th><Th numeric>Ingredients</Th><Th numeric>Used in orders</Th><Th>In use from</Th><Th>Status</Th></tr></THead>
              <TBody>
                {recipes.map((r) => (
                  <tr key={r.id}>
                    <Td><TextLink href={`/owner/recipes/${r.id}`}>Version {r.versionNumber}</TextLink></Td><Td numeric>{r.ingredients.length}</Td><Td numeric>{r._count.productionOrders}</Td>
                    <Td>{formatDateTime(r.effectiveFrom)}</Td><Td><StatusBadge status={r.status} /></Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
