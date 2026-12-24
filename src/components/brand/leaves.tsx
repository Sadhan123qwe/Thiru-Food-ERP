import { cn } from "@/lib/cn";

/** One leaf, pointing up and to the right, in a 100 by 100 box. */
export const LEAF = "M10 90C4 48 34 10 92 8C92 62 56 96 10 90Z";
const VEIN = "M10 90C32 62 52 42 74 26";

const Leaf = ({ className }: { className: string }) => (
  <svg viewBox="0 0 100 100" className={cn("leaf-settle absolute", className)}>
    <path d={LEAF} fill="currentColor" />
    <path d={VEIN} fill="none" strokeWidth="1.6" strokeLinecap="round" className="stroke-canvas" />
  </svg>
);

/** Large leaves that stay still behind the glass panels. Decoration only. */
export function Leaves({ place }: { place: "owner" | "employee" | "login" }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden print:hidden">
      {place === "owner" ? (
        <>
          <Leaf className="-top-28 -left-14 size-80 rotate-96 text-leaf-mist blur-sm" />
          <Leaf className="-right-32 -bottom-24 size-84 text-leaf-soft lg:top-10 lg:bottom-auto lg:size-116 lg:text-leaf-mid" />
          <Leaf className="-bottom-52 -left-40 size-120 text-leaf-pale" />
          <Leaf className="-bottom-28 left-[46%] size-76 rotate-74 text-leaf-soft max-lg:hidden" />
        </>
      ) : place === "employee" ? (
        <>
          <Leaf className="-bottom-10 -left-24 size-84 text-leaf-soft" />
          <Leaf className="-right-18 -bottom-12 size-68 -rotate-64 text-leaf-mid" />
        </>
      ) : (
        <>
          <Leaf className="-top-28 -left-24 size-76 rotate-96 text-leaf-mist blur-sm" />
          <Leaf className="top-[38%] left-[calc(50%+3rem)] size-96 text-leaf-mid" />
          <Leaf className="top-[64%] left-[calc(50%-20rem)] size-84 rotate-12 text-leaf-soft" />
        </>
      )}
    </div>
  );
}

/** A small leaf that fills from the stem to the tip. */
export function LeafProgress({ value, className }: { value: number; className?: string }) {
  const percent = Math.min(100, Math.max(0, value * 100));
  const clip =
    percent >= 100 ? undefined
    : percent <= 50 ? `polygon(0 100%, ${2 * percent}% 100%, 0 ${100 - 2 * percent}%)`
    : `polygon(0 0, ${2 * percent - 100}% 0, 100% ${200 - 2 * percent}%, 100% 100%, 0 100%)`;
  return (
    <svg aria-hidden viewBox="0 0 100 100" className={cn("size-10 shrink-0", className)}>
      <path d={LEAF} className="fill-leaf-pale" />
      {percent > 0 ? <path d={LEAF} className="fill-leaf" style={{ clipPath: clip, transformBox: "view-box" }} /> : null}
      <path d="M10 90C32 62 52 42 72 28" fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-white" />
    </svg>
  );
}
