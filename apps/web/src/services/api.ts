const BASE = process.env.NEXT_PUBLIC_API_URL || "";
export const apiUrl = (path: string) => `${BASE}/api${path}`;

export class ApiError extends Error {
  constructor(message: string, public status: number, public code: string, public details?: { field: string; message: string }[]) { super(message); }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Reads are retried while a sleeping backend (Render cold start) wakes up. Writes are never auto-repeated. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const method = init.method ?? "GET";
  const attempts = method === "GET" ? 4 : 1;
  for (let i = 1; ; i++) {
    let res: Response | undefined, json: { success?: boolean; data?: T; error?: { message: string; code: string; details?: ApiError["details"] } } | undefined;
    try {
      res = await fetch(apiUrl(path), {
        method, credentials: "include", signal: init.signal ?? AbortSignal.timeout(70_000),
        headers: init.body ? { "Content-Type": "application/json" } : undefined, body: init.body ? JSON.stringify(init.body) : undefined,
      });
      json = await res.json();
    } catch { /* network failure or a non-JSON gateway page */ }
    if (res && json && "data" in json && json.data !== undefined) return json.data;
    if (res && json?.error) throw new ApiError(json.error.message, res.status, json.error.code, json.error.details);
    if (i >= attempts) throw new ApiError("The server cannot be reached. It may be starting up; try again in a minute.", res?.status ?? 0, "NETWORK");
    await sleep(i * 3000);
  }
}
export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
