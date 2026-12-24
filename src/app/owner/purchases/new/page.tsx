import type { Metadata } from "next";
import { EmptyState, PageHeader, TextLink } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { ownerPage } from "@/lib/auth/page";
import { today } from "@/lib/dates";
import { materialOptions } from "@/modules/raw-materials/service";
import { activeSuppliers } from "@/modules/suppliers/service";
import { unitOptions } from "@/modules/units/options";
import { PurchaseForm } from "../purchase-form";

export const metadata: Metadata = { title: "Record purchase" };

export default async function NewPurchasePage() {
  const actor = await ownerPage();
  const [suppliers, materials, units] = await Promise.all([activeSuppliers(actor), materialOptions(actor), unitOptions()]);
  return (
    <>
      <PageHeader title="Record purchase" back={{ href: "/owner/purchases", label: "Purchases" }} />
      {suppliers.length && materials.length ? (
        <PurchaseForm suppliers={suppliers} materials={materials} units={units} today={today()} />
      ) : (
        <Card>
          <EmptyState title="Two things are needed first">
            Add at least one <TextLink href="/owner/suppliers">supplier</TextLink> and one <TextLink href="/owner/inventory/raw-materials">raw material</TextLink>, then come back.
          </EmptyState>
        </Card>
      )}
    </>
  );
}
