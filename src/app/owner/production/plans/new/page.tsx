import type { Metadata } from "next";
import { EmptyState, PageHeader, TextLink, single, type SearchParams } from "@/components/shared/page";
import { Card } from "@/components/ui/card";
import { ownerPage } from "@/lib/auth/page";
import { today } from "@/lib/dates";
import { activeEmployees } from "@/modules/employees/service";
import { productOptions } from "@/modules/products/service";
import { activeTeams } from "@/modules/teams/service";
import { PlanForm } from "../plan-form";

export const metadata: Metadata = { title: "New plan" };

export default async function NewPlanPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const actor = await ownerPage();
  const { date } = single(await searchParams);
  const [products, teams, employees] = await Promise.all([productOptions(actor), activeTeams(actor), activeEmployees(actor)]);
  return (
    <>
      <PageHeader title="New production plan" description="The plan is saved as a draft first. Nothing is released until you activate it." back={{ href: "/owner/production/plans", label: "Daily production plan" }} />
      {products.some((p) => p.recipeVersion !== null) ? (
        <PlanForm products={products} teams={teams} employees={employees} defaultDate={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today()} />
      ) : (
        <Card><EmptyState title="No product is ready to plan">Create a <TextLink href="/owner/products">product</TextLink> and activate its recipe first.</EmptyState></Card>
      )}
    </>
  );
}
