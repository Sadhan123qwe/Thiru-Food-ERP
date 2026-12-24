import { cn } from "@/lib/cn";

const TONES = {
  neutral: "bg-sunken text-soft",
  ok: "bg-ok-tint text-ok",
  warn: "bg-warn-tint text-warn",
  bad: "bg-bad-tint text-bad",
  info: "bg-info-tint text-info",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", className, ...props }: React.ComponentProps<"span"> & { tone?: Tone }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", TONES[tone], className)} {...props} />;
}

/** Every status in the system, in the words people use. */
const STATUS: Record<string, [label: string, tone: Tone]> = {
  DRAFT: ["Draft", "neutral"],
  POSTED: ["Posted", "ok"],
  CANCELLED: ["Cancelled", "bad"],
  ACTIVE: ["Active", "ok"],
  INACTIVE: ["Inactive", "neutral"],
  ARCHIVED: ["Archived", "neutral"],
  PLANNED: ["Planned", "info"],
  MATERIALS_ISSUED: ["Materials issued", "info"],
  IN_PROGRESS: ["In progress", "warn"],
  PARTIALLY_COMPLETED: ["Partly completed", "warn"],
  COMPLETED: ["Completed", "ok"],
  SUBMITTED: ["To review", "warn"],
  APPROVED: ["Approved", "ok"],
  REJECTED: ["Rejected", "bad"],
  CORRECTED: ["Corrected", "info"],
  CONFIRMED: ["Confirmed", "ok"],
  NORMAL: ["Normal", "ok"],
  LOW: ["Low", "warn"],
  OUT: ["Out of stock", "bad"],
  OK: ["Good", "ok"],
  SOON: ["Expires soon", "warn"],
  EXPIRED: ["Expired", "bad"],
  NO_DATE: ["No expiry date", "neutral"],
  USED_UP: ["Used up", "neutral"],
  ACCOUNTED: ["All accounted for", "ok"],
  IN_PRODUCTION: ["Still in production", "warn"],
  MISMATCH: ["Does not add up", "bad"],
};
export const statusLabel = (status: string) => STATUS[status]?.[0] ?? status;

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const [text, tone] = STATUS[status] ?? [status, "neutral" as Tone];
  return <Badge tone={tone}>{label ?? text}</Badge>;
}

export function PriorityBadge({ priority }: { priority: "LOW" | "NORMAL" | "HIGH" }) {
  if (priority === "NORMAL") return null;
  return <Badge tone={priority === "HIGH" ? "bad" : "neutral"}>{priority === "HIGH" ? "High priority" : "Low priority"}</Badge>;
}

const MOVEMENT: Record<string, string> = {
  PURCHASE: "Purchase",
  ISSUE_TO_PRODUCTION: "Issued to production",
  RETURN_FROM_PRODUCTION: "Returned to store",
  CONSUMPTION: "Consumed",
  WASTAGE: "Wasted",
  ADJUSTMENT_IN: "Adjustment in",
  ADJUSTMENT_OUT: "Adjustment out",
  REVERSAL: "Reversal",
  PRODUCTION_RECEIPT: "Production",
  RELEASE: "Approved for sale",
  SALES_HANDOVER: "Sales handover",
};
export const movementLabel = (type: string) => MOVEMENT[type] ?? type;
