import { conflict } from "./errors";

export const ORDER_STATUSES = [
  "DRAFT",
  "PLANNED",
  "MATERIALS_ISSUED",
  "IN_PROGRESS",
  "PARTIALLY_COMPLETED",
  "COMPLETED",
  "CANCELLED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Normal transitions. Leaving COMPLETED is only possible through `reopen`. */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  DRAFT: ["PLANNED", "CANCELLED"],
  PLANNED: ["MATERIALS_ISSUED", "CANCELLED"],
  // Back to PLANNED when an issue is cancelled; CANCELLED once material is returned.
  MATERIALS_ISSUED: ["IN_PROGRESS", "PLANNED", "CANCELLED"],
  IN_PROGRESS: ["PARTIALLY_COMPLETED", "COMPLETED"],
  PARTIALLY_COMPLETED: ["IN_PROGRESS", "COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
};

const REOPEN_TARGETS: readonly OrderStatus[] = ["IN_PROGRESS", "PARTIALLY_COMPLETED"];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  DRAFT: "Draft",
  PLANNED: "Planned",
  MATERIALS_ISSUED: "Materials issued",
  IN_PROGRESS: "In progress",
  PARTIALLY_COMPLETED: "Partly completed",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw conflict(
      "INVALID_STATUS_CHANGE",
      `An order that is "${ORDER_STATUS_LABEL[from]}" cannot become "${ORDER_STATUS_LABEL[to]}".`,
      { from, to },
    );
  }
}

/** Status after production totals change: any reported packet makes the order partly completed. */
export function progressStatus(good: number, rejected: number): "IN_PROGRESS" | "PARTIALLY_COMPLETED" {
  return good + rejected > 0 ? "PARTIALLY_COMPLETED" : "IN_PROGRESS";
}

export function assertReopen(from: OrderStatus, to: OrderStatus): void {
  if (from !== "COMPLETED" || !REOPEN_TARGETS.includes(to)) {
    throw conflict("INVALID_STATUS_CHANGE", "Only a completed order can be reopened.", { from, to });
  }
}

export const canIssueMaterial = (s: OrderStatus) =>
  s === "PLANNED" || s === "MATERIALS_ISSUED" || s === "IN_PROGRESS" || s === "PARTIALLY_COMPLETED";
export const canReport = (s: OrderStatus) => s === "IN_PROGRESS" || s === "PARTIALLY_COMPLETED";
export const canComplete = canReport;
export const canCancel = (s: OrderStatus) => canTransition(s, "CANCELLED");
export const isOpen = (s: OrderStatus) => s !== "COMPLETED" && s !== "CANCELLED";
