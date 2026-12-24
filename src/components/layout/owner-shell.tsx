"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChevronDown, Menu } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { Leaves } from "@/components/brand/leaves";
import { Logo } from "@/components/brand/logo";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { LogoutButton } from "./logout-button";

interface Section { label: string; pages: { href: string; label: string }[] }
const TODAY = "/owner/dashboard";
const LEFT: Section[] = [
  {
    label: "Production",
    pages: [
      { href: "/owner/production/plans", label: "Daily plan" },
      { href: "/owner/production/allocation", label: "Material allocation" },
      { href: "/owner/production/orders", label: "Monitoring" },
    ],
  },
  {
    label: "Stock",
    pages: [
      { href: "/owner/inventory/raw-materials", label: "Raw materials" },
      { href: "/owner/inventory/batches", label: "Batches" },
      { href: "/owner/purchases", label: "Purchases" },
      { href: "/owner/inventory/ledger", label: "Stock ledger" },
      { href: "/owner/suppliers", label: "Suppliers" },
    ],
  },
];
const RIGHT: Section[] = [
  { label: "Products", pages: [{ href: "/owner/products", label: "Products" }, { href: "/owner/recipes", label: "Recipes" }] },
  { label: "Sales", pages: [{ href: "/owner/finished-goods", label: "Finished stock" }, { href: "/owner/sales-handover", label: "Sales handover" }] },
];
const MORE: Section = {
  label: "More",
  pages: [{ href: "/owner/employees", label: "Employees" }, { href: "/owner/teams", label: "Teams" }, { href: "/owner/reports", label: "Reports" }, { href: "/owner/settings", label: "Settings" }],
};
const SECTIONS = [...LEFT, ...RIGHT, MORE];

const isAt = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
const pill = (active: boolean) =>
  cn("inline-flex min-h-11 items-center gap-1 rounded-full px-4.5 font-semibold transition-colors", active ? "bg-brand text-white" : "hover:bg-brand/10");

function SectionMenu({ section, pathname, footer }: { section: Section; pathname: string; footer?: React.ReactNode }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className={cn("group", pill(section.pages.some((page) => isAt(pathname, page.href))))}>
        {section.label} <ChevronDown aria-hidden className="size-4 transition-transform group-data-[state=open]:rotate-180" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content sideOffset={8} collisionPadding={16} className="z-40 min-w-56 rounded-card border bg-surface p-2 shadow-xl print:hidden">
          {section.pages.map((page) => (
            <DropdownMenu.Item key={page.href} asChild>
              <Link href={page.href} aria-current={isAt(pathname, page.href) ? "page" : undefined}
                className={cn("flex min-h-11 items-center rounded-full px-4 font-medium outline-none data-highlighted:bg-brand/10", isAt(pathname, page.href) && "bg-brand-tint text-brand-strong")}>
                {page.label}
              </Link>
            </DropdownMenu.Item>
          ))}
          {footer}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function OwnerShell({ businessName, userName, children }: { businessName: string; userName: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const current = SECTIONS.find((section) => section.pages.some((page) => isAt(pathname, page.href)));
  const today = <Link href={TODAY} aria-current={isAt(pathname, TODAY) ? "page" : undefined} className={pill(isAt(pathname, TODAY))}>Today</Link>;
  return (
    <div className="min-h-dvh">
      <Leaves place="owner" />

      <header className="mx-auto hidden max-w-7xl px-8 pt-4 lg:block print:hidden">
        <nav aria-label="Main" className="grid grid-cols-[1fr_auto_1fr] items-center gap-6">
          <div className="flex flex-wrap gap-1">{today}{LEFT.map((section) => <SectionMenu key={section.label} section={section} pathname={pathname} />)}</div>
          <Link href={TODAY} className="rounded-control"><Logo name={businessName} className="w-40" /></Link>
          <div className="flex flex-wrap justify-end gap-1">
            {RIGHT.map((section) => <SectionMenu key={section.label} section={section} pathname={pathname} />)}
            <SectionMenu section={MORE} pathname={pathname} footer={
              <div className="mt-2 border-t px-2 pt-2">
                <p className="truncate px-2 pb-1 text-sm text-soft">Signed in as {userName}</p>
                <DropdownMenu.Item asChild><LogoutButton className="w-full justify-start px-2 outline-none data-highlighted:bg-brand/10" /></DropdownMenu.Item>
              </div>
            } />
          </div>
        </nav>
        {current ? (
          <nav aria-label={current.label} className="mt-1 flex justify-center">
            <div className="glass flex gap-1 rounded-full border p-1">
              {current.pages.map((page) => (
                <Link key={page.href} href={page.href} aria-current={isAt(pathname, page.href) ? "page" : undefined}
                  className={cn("grid min-h-10 place-items-center rounded-full px-5 text-sm font-medium transition-colors", isAt(pathname, page.href) ? "bg-brand-tint font-semibold text-brand-strong" : "hover:bg-brand/10")}>
                  {page.label}
                </Link>
              ))}
            </div>
          </nav>
        ) : null}
      </header>

      <header className="flex items-center justify-between gap-4 px-4 pt-3 sm:px-6 lg:hidden print:hidden">
        <Link href={TODAY} className="rounded-control"><Logo name={businessName} className="w-28" /></Link>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger aria-label="Open menu" className="glass inline-flex h-12 items-center gap-2 rounded-full border px-4.5 font-semibold"><Menu aria-hidden className="size-5" /> Menu</DialogTrigger>
          <DialogContent title="Menu">
            <nav aria-label="Main" className="space-y-5">
              <Link href={TODAY} onClick={() => setOpen(false)} aria-current={isAt(pathname, TODAY) ? "page" : undefined} className={cn(pill(isAt(pathname, TODAY)), "flex")}>Today</Link>
              {SECTIONS.map((section) => (
                <div key={section.label}>
                  <p className="mb-1 px-4.5 text-sm font-semibold text-soft">{section.label}</p>
                  <ul>
                    {section.pages.map((page) => (
                      <li key={page.href}><Link href={page.href} onClick={() => setOpen(false)} aria-current={isAt(pathname, page.href) ? "page" : undefined} className={cn(pill(isAt(pathname, page.href)), "flex")}>{page.label}</Link></li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
            <div className="mt-5 flex items-center justify-between gap-2 border-t pt-4">
              <p className="min-w-0 truncate text-sm text-soft">Signed in as {userName}</p>
              <LogoutButton size="sm" />
            </div>
          </DialogContent>
        </Dialog>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-12 sm:px-6 lg:px-8 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}
