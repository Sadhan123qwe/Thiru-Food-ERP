import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BatchTable } from "@/components/shared/batch-table";
import { MaterialLedgerTable } from "@/components/shared/material-ledger-table";
import { EmptyState, PageHeader, Pagination, TextLink, single, type SearchParams } from "@/components/shared/page";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader, Details } from "@/components/ui/card";
import { TBody, THead, Table, Td, Th } from "@/components/ui/table";
import { dec } from "@/domain/decimal";
import { ownerPage } from "@/lib/auth/page";
import { formatDate } from "@/lib/dates";
import { formatMoney, formatNumber, formatQuantity } from "@/lib/format";
import { batchOption } from "@/lib/batch-label";
import { orNotFound } from "@/lib/page-data";
import { listBatches, storeBatches } from "@/modules/material-batches/service";
import { getMaterial, ledgerQuery, materialLedger, materialPurchases } from "@/modules/raw-materials/service";
import { unitOptions } from "@/modules/units/options";
import { AdjustDialog, MaterialDialog } from "../material-dialogs";

export const metadata: Metadata = { title: "Raw material" };

export default async function MaterialPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const search = single(await searchParams);
  const material = await orNotFound(id, () => getMaterial(actor, id), notFound);
  const [ledger, purchases, units, batches, stored] = await Promise.all([
    materialLedger(actor, { ...ledgerQuery.parse(search), materialId: id }), materialPurchases(actor, id, 10), unitOptions(),
    listBatches(actor, { materialId: id, view: "IN_STOCK", pageSize: 50 }), storeBatches(actor, [id]),
  ]);
  const unit = material.baseUnit.code;
  // Show the low-stock level in the unit it is usually bought in, when that stays exact.
  const purchaseUnit = units.find((u) => u.id === material.defaultPurchaseUnitId) ?? units.find((u) => u.id === material.baseUnitId)!;
  return (
    <>
      <PageHeader
        title={material.materialName}
        description={material.description}
        back={{ href: "/owner/inventory/raw-materials", label: "Raw materials" }}
        badge={<><StatusBadge status={material.level} />{material.isActive ? null : <StatusBadge status="INACTIVE" />}</>}
      >
        <AdjustDialog materialId={id} units={units} dimension={material.baseUnit.dimension} batches={stored.map((batch) => batchOption(batch, unit))} />
        <MaterialDialog
          units={units}
          material={{
            id, materialCode: material.materialCode, materialName: material.materialName, category: material.category, description: material.description,
            isActive: material.isActive, dimension: material.baseUnit.dimension,
            minimumStock: dec(material.minimumStockBase).div(purchaseUnit.factor).toDecimalPlaces(4).toString(),
            minimumStockUnitId: purchaseUnit.id, defaultPurchaseUnitId: material.defaultPurchaseUnitId,
          }}
        />
      </PageHeader>
      <div className="space-y-6">
        <Card>
          <CardBody className="pt-5">
            <Details
              items={[
                ["In store", <span key="s" className="text-xl">{formatQuantity(material.stock, unit)}</span>],
                ...(material.expired.greaterThan(0) ? ([["Expired", <span key="e" className="text-xl text-bad">{formatQuantity(material.expired, unit)}</span>]] as [string, React.ReactNode][]) : []),
                ["Low-stock level", material.minimumStockBase.greaterThan(0) ? formatQuantity(material.minimumStockBase, unit) : "No alert"],
                ["Code", material.materialCode],
                ["Category", material.category],
              ]}
            />
            {material.inProduction.length > 0 ? (
              <p className="mt-5 text-sm text-soft">
                Held in production:{" "}
                {material.inProduction.map((held, index) => (
                  <span key={held.order.id}>{index > 0 ? ", " : ""}{formatQuantity(held.quantityBase, unit)} for <TextLink href={`/owner/production/orders/${held.order.id}`}>{held.order.orderNumber}</TextLink></span>
                ))}
              </p>
            ) : null}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Batches in stock" description="Every purchase is its own batch. The one that expires first is used first."><TextLink href={`/owner/inventory/batches?materialId=${id}`} className="text-sm">All batches</TextLink></CardHeader>
          {batches.rows.length ? <BatchTable rows={batches.rows} showMaterial={false} /> : <EmptyState title="Nothing in stock">A batch is created when you post a purchase or add opening stock.</EmptyState>}
        </Card>
        <Card>
          <CardHeader title="Movements" description="Every change to this material, newest first." />
          {ledger.rows.length ? <MaterialLedgerTable rows={ledger.rows} showMaterial={false} /> : <EmptyState title="No movements yet">Post a purchase or add opening stock.</EmptyState>}
          <Pagination {...ledger} params={search} />
        </Card>
        {purchases.length > 0 ? (
          <Card>
            <CardHeader title="Latest purchases" />
            <Table>
              <THead><tr><Th>Date</Th><Th>Purchase</Th><Th>Supplier</Th><Th numeric>Quantity</Th><Th numeric>Rate</Th><Th numeric>Amount</Th></tr></THead>
              <TBody>
                {purchases.map((item) => (
                  <tr key={item.id}>
                    <Td>{formatDate(item.purchase.purchaseDate)}</Td>
                    <Td><TextLink href={`/owner/purchases/${item.purchaseId}`}>{item.purchase.purchaseNumber}</TextLink></Td>
                    <Td>{item.purchase.supplier.supplierName}</Td>
                    <Td numeric>{formatNumber(item.quantity)} {item.unit.code}</Td>
                    <Td numeric>{item.unitPrice ? `${formatMoney(item.unitPrice)} / ${item.unit.code}` : "–"}</Td>
                    <Td numeric>{formatMoney(item.totalPrice)}</Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          </Card>
        ) : null}
      </div>
    </>
  );
}
