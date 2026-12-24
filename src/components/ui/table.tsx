import { cn } from "@/lib/cn";

/** Scrolls inside its own container, so wide tables never push the page sideways. */
export function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div className="table-scroll relative w-full overflow-x-auto print:overflow-visible">
      <table className={cn("w-full border-collapse text-left text-sm", className)} {...props} />
    </div>
  );
}

export const THead = (props: React.ComponentProps<"thead">) => <thead className="border-y bg-brand/5 text-soft print:bg-transparent" {...props} />;
export const TBody = (props: React.ComponentProps<"tbody">) => <tbody className="divide-y" {...props} />;
export const TFoot = (props: React.ComponentProps<"tfoot">) => <tfoot className="border-t-2 font-semibold" {...props} />;

export function Th({ className, numeric, ...props }: React.ComponentProps<"th"> & { numeric?: boolean }) {
  return <th scope="col" className={cn("px-2 py-2.5 font-medium sm:px-3 whitespace-nowrap first:pl-5 last:pr-5 print:first:pl-0", numeric && "text-right", className)} {...props} />;
}

export function Td({ className, numeric, ...props }: React.ComponentProps<"td"> & { numeric?: boolean }) {
  return <td className={cn("px-2 py-3 align-middle first:min-w-28 sm:px-3 sm:first:min-w-32 first:pl-5 last:pr-5 print:first:pl-0", numeric && "text-right whitespace-nowrap tabular-nums", className)} {...props} />;
}
