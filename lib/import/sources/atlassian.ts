/**
 * Minimal Atlassian REST client for the importer.
 *
 * Only the configured origin is contacted (the export cannot point us at
 * another host), 429/5xx responses are retried honouring Retry-After, and
 * credentials never appear in errors or logs.
 */
import { retryAfterMs, withRetry } from "@/lib/import/backoff";

export type AtlassianClientOptions = {
  baseUrl: string;
  /** Cloud: account email + API token. DC: a personal access token (no email). */
  email?: string;
  token?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  attempts?: number;
};

export type AtlassianClient = {
  baseUrl: string;
  getJson<T>(path: string, query?: Record<string, string | number | undefined>): Promise<T>;
  getBytes(path: string): Promise<Buffer>;
};

type HttpError = Error & { status: number; retryAfter: string | null };

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const MAX_ERROR_BODY = 300;

/** Provider messages can echo the Authorization header; strip anything token-like. */
function sanitise(text: string, token?: string): string {
  let safe = text.replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
  if (token) safe = safe.split(token).join("[redacted]");
  return safe.slice(0, MAX_ERROR_BODY);
}

export function createAtlassianClient(options: AtlassianClientOptions): AtlassianClient {
  const base = new URL(options.baseUrl);
  if (!/^https?:$/.test(base.protocol)) throw new Error("The Atlassian base URL must be http(s)");
  if (base.username || base.password) throw new Error("Put credentials in the environment, not the URL");
  const doFetch = options.fetchImpl ?? fetch;
  const auth = options.token
    ? `Basic ${Buffer.from(options.email ? `${options.email}:${options.token}` : `:${options.token}`).toString("base64")}`
    : null;

  const request = async (path: string, query?: Record<string, string | number | undefined>): Promise<Response> => {
    const url = new URL(path, base);
    // The only origin we ever talk to is the configured one.
    if (url.origin !== base.origin) throw new Error(`Refusing to contact ${url.origin}`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return withRetry(
      async () => {
        const response = await doFetch(url, {
          headers: { accept: "application/json", ...(auth ? { authorization: auth } : {}) },
        });
        if (response.ok) return response;
        const body = await response.text().catch(() => "");
        const error = new Error(`${response.status} for ${url.pathname}: ${sanitise(body, options.token)}`) as HttpError;
        error.status = response.status;
        error.retryAfter = response.headers.get("retry-after");
        throw error;
      },
      {
        attempts: options.attempts ?? 3,
        sleep: options.sleep,
        retryIf: (error) => RETRYABLE.has((error as HttpError).status),
        retryAfter: (error) => retryAfterMs((error as HttpError).retryAfter),
      },
    );
  };

  return {
    baseUrl: base.origin,
    getJson: async <T>(path: string, query?: Record<string, string | number | undefined>): Promise<T> => {
      const response = await request(path, query);
      return (await response.json()) as T;
    },
    getBytes: async (path: string): Promise<Buffer> => {
      const response = await request(path);
      return Buffer.from(await response.arrayBuffer());
    },
  };
}
