import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { rootCertificates } from "node:tls";
import { UpstreamError, ValidationError } from "@/lib/errors";
import { validateWebhookUrl } from "@/lib/webhooks/url-guard";

export type GitHttpMethod = "GET" | "POST" | "DELETE";

export type GitHttpRequest = {
  method: GitHttpMethod;
  url: string;
  headers?: Record<string, string>;
  body?: string;
  /** Private-network targets allowed (operator allowlist); blocked ranges stay blocked. */
  allowPrivateNetwork?: boolean;
  /** Extra CA trust anchor(s) for TLS; verification itself is never disabled. */
  caCert?: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
};

export type GitHttpResponse = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  /** Parsed JSON body, or null when the body is not JSON. */
  json: unknown;
};

export type GitHttpClient = (request: GitHttpRequest) => Promise<GitHttpResponse>;

export class GitUpstreamError extends UpstreamError {
  readonly status: number | null;
  /** `message` is the English detail for logs; `key` (under `errors.git`) is what people see. */
  constructor(message: string, key: string, status: number | null = null) {
    super({ key: `git.${key}`, values: status === null ? undefined : { status } });
    this.message = message;
    this.name = "GitUpstreamError";
    this.status = status;
  }
}

/** Whether `hostname` is an exact operator-allowlisted private GitLab host. */
export function isAllowlistedPrivateHost(hostname: string, allowlist: readonly string[]): boolean {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  return allowlist.some((entry) => entry.toLowerCase().replace(/\.$/, "") === host);
}

const GUARD_REASONS = ["unresolved", "blocked", "privateNetwork", "cleartextPublic"] as const;

/**
 * Validates a Git API base URL at save time (scheme/credentials/host rules
 * shared with outbound webhooks). Private addresses resolve only when the
 * exact host is on the operator allowlist — link-local and metadata
 * addresses stay blocked either way.
 */
export async function validateGitBaseUrl(
  raw: string,
  options: { provider: "github" | "gitlab"; gitlabPrivateHosts?: readonly string[] },
): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    throw new ValidationError({ key: "git.url.invalid" }, { baseUrl: "invalid" });
  }
  if (parsed.search || parsed.hash) throw new ValidationError({ key: "git.url.query" }, { baseUrl: "invalid" });
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const allowPrivate = options.provider === "gitlab" && isAllowlistedPrivateHost(hostname, options.gitlabPrivateHosts ?? []);
  const target = await validateWebhookUrl(parsed.toString(), allowPrivate).catch((error: unknown) => {
    if (error instanceof ValidationError) {
      // The shared guard has untranslated text and names the AI setting.
      const reason = GUARD_REASONS.find((entry) => entry === error.fields.url) ?? "invalid";
      throw new ValidationError({ key: `git.url.${reason}` }, { baseUrl: "invalid" });
    }
    throw error;
  });
  return target.url.replace(/\/+$/, "");
}

/** Default response cap for provider API reads (PR lists are the largest). */
const DEFAULT_MAX_RESPONSE_BYTES = 1_048_576;

/**
 * Guarded provider-API request: the URL is validated and DNS-pinned exactly
 * like outbound webhook delivery (no re-resolution race, no redirects),
 * extended from POST-only to GET/POST with an optional extra CA anchor for
 * self-hosted GitLab TLS. Certificate checks are never turned off.
 */
export const pinnedGitRequest: GitHttpClient = async (input) => {
  const timeoutMs = input.timeoutMs ?? 15_000;
  const maxBytes = input.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  let target: Awaited<ReturnType<typeof validateWebhookUrl>>;
  try {
    target = await validateWebhookUrl(input.url, input.allowPrivateNetwork ?? false);
  } catch (error) {
    throw new GitUpstreamError(error instanceof Error ? error.message : "Invalid Git URL", "urlRejected");
  }
  const endpoint = new URL(target.url);
  const transport = endpoint.protocol === "https:" ? httpsRequest : httpRequest;
  const body = input.body;
  return new Promise<GitHttpResponse>((resolve, reject) => {
    const request = transport(
      {
        hostname: target.hostname,
        port: endpoint.port || undefined,
        path: `${endpoint.pathname}${endpoint.search}`,
        method: input.method,
        headers: {
          accept: "application/json",
          ...(body !== undefined ? { "content-type": "application/json", "content-length": Buffer.byteLength(body) } : {}),
          ...(input.headers ?? {}),
        },
        ...(endpoint.protocol === "https:" && input.caCert ? { ca: [...rootCertificates, input.caCert] } : {}),
        servername: target.hostname,
        lookup: (_hostname, options, callback) => {
          if (options.all) callback(null, [{ address: target.address, family: target.family }]);
          else callback(null, target.address, target.family);
        },
        timeout: timeoutMs,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) request.destroy(new GitUpstreamError("Git provider response too large", "tooLarge"));
          else chunks.push(chunk);
        });
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json: unknown = null;
          try {
            json = JSON.parse(text) as unknown;
          } catch {
            json = null;
          }
          resolve({ status: response.statusCode ?? 0, headers: response.headers, text, json });
        });
        response.on("error", reject);
      },
    );
    request.on("timeout", () => request.destroy(new GitUpstreamError("Git provider request timed out", "timeout")));
    request.on("error", (error: NodeJS.ErrnoException) =>
      reject(
        error instanceof GitUpstreamError
          ? error
          : new GitUpstreamError(`Git provider request failed: ${error.code ?? error.message}`, "unreachable"),
      ),
    );
    request.end(body);
  });
};

/** Throws GitUpstreamError unless the reply is 2xx; returns the parsed body. */
export function requireOk(response: GitHttpResponse, what: string): unknown {
  if (response.status >= 200 && response.status < 300) return response.json;
  throw new GitUpstreamError(`${what} failed with HTTP ${response.status}`, "requestFailed", response.status);
}
