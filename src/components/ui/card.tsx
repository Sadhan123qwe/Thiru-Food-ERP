import { cn } from "@/lib/cn";

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("glass min-w-0 animate-rise overflow-clip rounded-card border print-plain", className)} {...props} />;
}

export function CardHeader({ title, description, children, className }: { title: string; description?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4.5 pb-3 print:px-0", className)}>
      <div className="min-w-0">
        <h2 className="font-display text-2xl leading-tight text-brand">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-soft">{description}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2 print:hidden">{children}</div> : null}
    </div>
  );
}

export const CardBody = ({ className, ...props }: React.ComponentProps<"div">) => (
  <div className={cn("px-5 pt-1 pb-5 print:px-0", className)} {...props} />
);

/** Label and value pairs. */
export function Details({ items, className }: { items: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4", className)}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm text-soft">{label}</dt>
          <dd className="mt-0.5 font-medium break-words">{value ?? "–"}</dd>
        </div>
      ))}
    </dl>
  );
}
