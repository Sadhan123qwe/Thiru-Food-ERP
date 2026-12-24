/** A broken business rule. Mapped to an HTTP response by the API layer. */
export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number = 422,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "DomainError";
  }
}

export const notFound = (what: string) => new DomainError("NOT_FOUND", `${what} was not found.`, 404);
export const conflict = (code: string, message: string, details?: unknown) =>
  new DomainError(code, message, 409, details);
export const invalid = (code: string, message: string, details?: unknown) =>
  new DomainError(code, message, 422, details);
export const forbidden = (message = "You do not have permission to do this.") =>
  new DomainError("FORBIDDEN", message, 403);
