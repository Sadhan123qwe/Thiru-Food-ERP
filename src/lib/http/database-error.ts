import { DomainError } from "@/domain/errors";

const FIELD_LABEL: [RegExp, string][] = [
  [/username/, "username"],
  [/employee_?code/i, "employee code"],
  [/material_?code/i, "material code"],
  [/material_?name/i, "material name"],
  [/product_?code/i, "product code"],
  [/product_?name/i, "product name"],
  [/supplier_?name/i, "supplier name"],
  [/team_?name/i, "team name"],
  [/measurement_units|\bcode\b|\bname\b/i, "name or code"],
];

export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "P2002";
}

/** Turns constraint violations into readable messages; anything else is unexpected. */
export function databaseError(error: unknown): DomainError | null {
  const { code, meta, message } = (error ?? {}) as { code?: string; meta?: unknown; message?: string };
  if (code === "P2002") {
    const text = `${JSON.stringify(meta ?? {})} ${message ?? ""}`;
    const label = FIELD_LABEL.find(([pattern]) => pattern.test(text))?.[1];
    return new DomainError(
      "ALREADY_EXISTS",
      label ? `This ${label} is already in use.` : "This record already exists.",
      409,
    );
  }
  if (code === "P2003") return new DomainError("INVALID_REFERENCE", "A selected record no longer exists or is in use.", 409);
  if (code === "P2025") return new DomainError("NOT_FOUND", "This record was not found.", 404);
  if (code === "P2028") return new DomainError("BUSY", "The system is busy. Nothing was saved; please try again.", 503);
  return null;
}
