"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Leaves } from "@/components/brand/leaves";
import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/cn";
import { LogoutButton } from "./logout-button";

const NAV = [
  { href: "/employee/dashboard", label: "Today" },
  { href: "/employee/orders", label: "Orders" },
  { href: "/employee/history", label: "History" },
  { href: "/employee/profile", label: "Profile" },
];

export function EmployeeShell({ businessName, userName, children }: { businessName: string; userName: string; children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-dvh pb-28 print:pb-0">
      <Leaves place="employee" />
      <header className="mx-auto flex max-w-2xl items-center justify-between gap-4 px-4 pt-4 print:hidden">
        <Link href="/employee/dashboard" className="rounded-control"><Logo name={businessName} className="w-28" /></Link>
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate font-medium">{userName}</span>
          <LogoutButton size="sm" className="px-3" />
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-5 print:max-w-none print:p-0">{children}</main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg px-4 pb-[max(0.875rem,env(safe-area-inset-bottom))] print:hidden">
        <div className="grid grid-cols-4 rounded-full border bg-surface p-1.5 shadow-[0_18px_36px_-18px_rgb(18_72_38/0.55)]">
          {NAV.map(({ href, label }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined}
                className={cn("grid h-12 place-items-center rounded-full font-medium transition-colors", active ? "bg-brand font-semibold text-white" : "hover:bg-brand/10")}>
                {label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
