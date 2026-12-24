import { cn } from "@/lib/cn";

// The line of the logo: from inside the ring, once around, and out into the stem.
const LINE = "M780 496C905 360 790 98 540 98C350 98 224 240 224 400C224 580 370 712 545 712C740 712 890 560 950 400";
const LENGTH = 2113;
const LEAVES: [from: number, path: string][] = [
  [0.33, "M948 397C888 387 886 348 897 316C934 338 954 362 948 397Z"],
  [0.66, "M953 403C1002 360 1062 368 1104 415C1050 450 992 441 953 403Z"],
  [1, "M952 394C930 302 978 240 1088 236C1060 294 1060 376 952 394Z"],
];

/**
 * The logo's ring as a progress line. It grows with the packets, and its three leaves turn
 * green on the way. The last one turns green when nothing is left to make.
 * `added` is what is being counted right now and not reported yet.
 */
export function ProgressVine({ made, left, added = 0, className, children }: { made: number; left: number; added?: number; className?: string; children: React.ReactNode }) {
  const total = made + left;
  const share = (packets: number) => (total > 0 ? Math.min(1, packets / total) : 0);
  const reached = share(made + added);
  const line = (value: number) => ({ strokeDasharray: LENGTH, strokeDashoffset: LENGTH * (1 - value) });
  return (
    <div className={cn("@container relative w-full", className)}>
      <svg aria-hidden viewBox="200 78 920 656" className="block h-auto w-full" fill="none" strokeWidth="16" strokeLinecap="round">
        <path d={LINE} className="stroke-leaf-pale" />
        {added > 0 ? <path d={LINE} className="vine-line stroke-leaf-new" style={line(reached)} /> : null}
        {/* A round line end would show as a dot at zero. */}
        {made > 0 ? <path d={LINE} className="vine-line stroke-leaf" style={line(share(made))} /> : null}
        {LEAVES.map(([from, path]) => <path key={from} d={path} stroke="none" className={cn("transition-[fill] duration-500", reached >= from ? "fill-leaf" : "fill-leaf-pale")} />)}
        <path d="M960 382C984 338 1008 308 1038 282M968 403C1000 399 1030 402 1058 408" strokeWidth="5" className="stroke-canvas" />
      </svg>
      <div className="absolute top-[49.5%] left-[35.5%] w-[56%] -translate-x-1/2 -translate-y-1/2 text-center">{children}</div>
    </div>
  );
}

/** The large number inside the ring. It scales with the ring. */
export const VineNumber = ({ children }: { children: React.ReactNode }) => (
  <span className="block font-display text-[25cqw] leading-[0.86] text-brand">{children}</span>
);
