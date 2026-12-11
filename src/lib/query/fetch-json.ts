// The browser side of the /api/q endpoints: GET, same-origin cookies, JSON.

/** A /api/q answer that wasn't OK. 401 signed out, 403 no access, 5xx server. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal, credentials: "same-origin", headers: { accept: "application/json" } });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new HttpError(res.status, body?.error ?? "Couldn't load. Try again.");
  }
  return (await res.json()) as T;
}

/** Retry once, and only when it might help: never for signed out, no access
 *  or not found (they won't change by asking again). */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof HttpError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}
