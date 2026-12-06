import type { ActionResult } from "@/lib/action-result";

/** Small browser-side helper for the JSON API. Never throws on expected failures. */
export async function requestJson<T>(url: string, method: "GET" | "POST" | "DELETE", body?: unknown): Promise<ActionResult<T>> {
  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (payload && typeof payload === "object" && "ok" in payload) {
      return payload as ActionResult<T>;
    }
  } catch {
    // Fall through to the generic network error below.
  }
  return { ok: false, error: { code: "network", message: "Request could not be completed" } };
}

export function postJson<T>(url: string, body: unknown): Promise<ActionResult<T>> {
  return requestJson<T>(url, "POST", body);
}
