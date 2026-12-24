/** Browser-side helper for calling the JSON API. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly status: number,
    public readonly fields: Record<string, string> = {},
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("No connection. Check the network and try again.", "NETWORK", 0);
  }
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/api/auth")) window.location.assign("/login");
    const error = json?.error ?? {};
    throw new ApiError(
      error.message ?? "Something went wrong. Please try again.",
      error.code ?? "UNKNOWN",
      response.status,
      error.fields,
      error.details,
    );
  }
  return json?.data as T;
}
