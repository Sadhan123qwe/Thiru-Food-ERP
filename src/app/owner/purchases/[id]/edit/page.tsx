import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/page";
import { ownerPage } from "@/lib/auth/page";
import { dateString, today } from "@/lib/dates";
import { orNotFound } from "@/lib/page-data";
import { getPurchase } from "@/modules/purchases/service";
import { materialOptions } from "@/modules/raw-materials/service";
import { activeSuppliers } from "@/modules/suppliers/service";
import { unitOptions } from "@/modules/units/options";
import { PurchaseForm } from "../../purchase-form";

export const metadata: Metadata = { title: "Edit purchase" };

export default async function EditPurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await ownerPage();
  const { id } = await params;
  const purchase = await orNotFound(id, () => getPurchase(actor, id), notFound);
  if (purchase.status !== "DRAFT") redirect(`/owner/purchases/${id}`);
  const [suppliers, materials, units] = await Promise.all([activeSuppliers(actor), materialOptions(actor), unitOptions()]);
  return (
    <>
      <PageHeader title={`Edit ${purchase.purchaseNumber}`} back={{ href: `/owner/purchases/${id}`, label: purchase.purchaseNumber }} />
      <PurchaseForm
        suppliers={suppliers} materials={materials} units={units} today={today()}
        purchase={{
          id, supplierId: purchase.supplierId, purchaseDate: dateString(purchase.purchaseDate), invoiceNumber: purchase.invoiceNumber ?? "", notes: purchase.notes ?? "",
          items: purchase.items.map((item) => ({ rawMaterialId: item.rawMaterialId, quantity: item.quantity.toString(), unitId: item.unitId, unitPrice: item.unitPrice?.toString() ?? "", expiryDate: item.expiryDate ? dateString(item.expiryDate) : "", supplierBatchNumber: item.supplierBatchNumber ?? "" })),
        }}
      />
    </>
  );
}
