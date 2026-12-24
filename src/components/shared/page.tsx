import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { Button, buttonStyles } from "@/components/ui/button";
import { cn } from "@/lib/cn";

export function PageHeader({
  title, description, back, badge, children,
}: { title: string; description?: React.ReactNode; back?: { href: string; label: string }; badge?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {back ? (
          <Link href={back.href} className="mb-1.5 inline-flex items-center min-h-8 gap-1 text-sm font-medium text-soft hover:text-ink print:hidden">
            <ArrowLeft className="size-3.5" /> {back.label}
          </Link>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="font-display text-4xl leading-none text-brand sm:text-[2.75rem]">{title}</h1>
          {badge}
        </div>
        {description ? <p className="mt-1 max-w-2xl text-soft">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2 print:hidden">{children}</div> : null}
    </header>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon?: LucideIcon; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {Icon ? <Icon className="mb-3 size-7 text-line-strong" aria-hidden /> : null}
      <p className="font-medium">{title}</p>
      {children ? <div className="mt-1 max-w-md text-sm text-soft [&_a]:font-medium [&_a]:text-brand [&_a]:underline">{children}</div> : null}
    </div>
  );
}

export type SearchParams = Record<string, string | string[] | undefined>;

/** Keeps the first value of each parameter, as the filters expect. */
export function single(params: SearchParams): Record<string, string> {
  return Object.fromEntries(
    Object.entries(params).flatMap(([key, value]) => {
      const first = Array.isArray(value) ? value[0] : value;
      return first ? [[key, first]] : [];
    }),
  );
}

export function hrefWith(params: Record<string, string>, changes: Record<string, string | number | undefined>): string {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined || value === "") next.delete(key);
    else next.set(key, String(value));
  }
  return `?${next}`;
}

export function Pagination({ page, pageSize, total, params }: { page: number; pageSize: number; total: number; params: Record<string, string> }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const link = (target: number, label: string, icon: React.ReactNode) =>
    target >= 1 && target <= pages ? (
      <Link href={hrefWith(params, { page: target })} aria-label={label} className={buttonStyles({ variant: "secondary", size: "icon" })}>{icon}</Link>
    ) : (
      <Button variant="secondary" size="icon" disabled aria-label={label}>{icon}</Button>
    );
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-4 border-t px-5 py-3 text-sm text-soft print:hidden">
      <span className="tabular-nums">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total.toLocaleString("en-IN")}</span>
      {pages > 1 ? (
        <span className="flex gap-1.5">{link(page - 1, "Previous page", <ChevronLeft />)}{link(page + 1, "Next page", <ChevronRight />)}</span>
      ) : null}
    </nav>
  );
}

/** Column header that toggles sorting through the URL. */
export function SortLink({ column, params, defaultColumn, children }: { column: string; params: Record<string, string>; defaultColumn: string; children: React.ReactNode }) {
  const active = (params.sort ?? defaultColumn) === column;
  const descending = params.dir === "desc";
  return (
    <Link href={hrefWith(params, { sort: column, dir: active && !descending ? "desc" : "asc", page: undefined })} className="inline-flex items-center gap-1 hover:text-ink">
      {children}
      <span aria-hidden className={cn("text-xs", !active && "opacity-0")}>{descending ? "↓" : "↑"}</span>
      {active ? <span className="sr-only">, sorted {descending ? "descending" : "ascending"}</span> : null}
    </Link>
  );
}

export const TextLink = ({ className, ...props }: React.ComponentProps<typeof Link>) => (
  <Link className={cn("font-medium text-brand underline-offset-2 hover:underline", className)} {...props} />
);
