import { DomainError, forbidden } from "@/domain/errors";

/** Who is performing an operation. Passed explicitly to every service function. */
export interface Actor {
  userId: string;
  name: string;
  username: string;
  role: "OWNER" | "EMPLOYEE";
  employeeId: string | null;
  ip?: string | null;
}

export function requireOwner(actor: Actor): void {
  if (actor.role !== "OWNER") throw forbidden("Only the owner can do this.");
}

/** Returns the employee id behind the login. */
export function requireEmployee(actor: Actor): string {
  if (actor.role !== "EMPLOYEE" || !actor.employeeId) {
    throw forbidden("Only an employee with an assignment can do this.");
  }
  return actor.employeeId;
}

export const unauthenticated = () => new DomainError("UNAUTHENTICATED", "Please sign in to continue.", 401);
