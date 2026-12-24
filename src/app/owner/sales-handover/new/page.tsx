import type { Metadata } from "next";
import { EmptyState, PageHeader, TextLink } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { ownerPage } from "@/lib/auth/page";
import { today } from "@/lib/dates";
import { listFinishedGoods } from "@/modules/finished-goods/service";
import { HandoverForm } from "../handover-form";

export const metadata: Metadata = { title: "New handover" };

export default async function NewHandoverPage() {
  const actor = await ownerPage();
  const { rows } = await listFinishedGoods(actor, { pageSize: 100 });
  const products = rows.filter((r) => r.available > 0).map((r) => ({ id: r.productId, productName: r.productName, available: r.available }));
  return (
    <>
      <PageHeader title="New sales handover" back={{ href: "/owner/sales-handover", label: "Sales handover" }} />
      {products.length ? <HandoverForm products={products} today={today()} /> : <Card><EmptyState title="There is no finished stock to hand over">Packets become available when you approve the production reports. See <TextLink href="/owner/production/orders">production monitoring</TextLink>.</EmptyState></Card>}
    </>
  );
}
