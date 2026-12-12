import { safeEqualHex, sha256Hex } from "@/lib/auth/crypto";
import { signPayload } from "@/lib/webhooks/service";
import type { IntegrationProvider } from "./providers";

/**
 * Inbound signature/token verification (G2/G9). Providers prove themselves
 * with a shared secret (HMAC over the raw body, or a plain token for
 * GitLab/generic); comparisons are constant-time via hashed digests, the
 * same pattern the internal jobs routes use.
 */
function digestMatches(expectedHex: string, presentedHex: string): boolean {
  return safeEqualHex(sha256Hex(expectedHex), sha256Hex(presentedHex));
}

function tokenMatches(expected: string, presented: string | null): boolean {
  if (!presented) return false;
  return safeEqualHex(sha256Hex(expected), sha256Hex(presented));
}

function hmacHex(secret: string, rawBody: string): string {
  return signPayload(secret, rawBody);
}

export function signatureMatches(provider: IntegrationProvider, secret: string, headers: Headers, rawBody: string): boolean {
  switch (provider) {
    case "github": {
      const presented = headers.get("x-hub-signature-256")?.replace(/^sha256=/, "");
      return presented ? digestMatches(hmacHex(secret, rawBody), presented) : false;
    }
    case "gitea": {
      const presented = headers.get("x-gitea-signature");
      return presented ? digestMatches(hmacHex(secret, rawBody), presented) : false;
    }
    case "forgejo": {
      const presented = headers.get("x-forgejo-signature");
      return presented ? digestMatches(hmacHex(secret, rawBody), presented) : false;
    }
    case "gitlab":
      return tokenMatches(secret, headers.get("x-gitlab-token"));
    case "generic": {
      const signature = headers.get("x-agile-signature")?.replace(/^sha256=/, "");
      if (signature) return digestMatches(hmacHex(secret, rawBody), signature);
      return tokenMatches(secret, headers.get("x-agile-token"));
    }
  }
}

/**
 * Provider delivery id for receipt dedupe; null when the provider sent none.
 * Generic callers may omit the header, so their payload `id` is the fallback.
 */
export function deliveryIdFor(provider: IntegrationProvider, headers: Headers, payload?: unknown): string | null {
  switch (provider) {
    case "github":
      return headers.get("x-github-delivery");
    case "gitlab":
      return headers.get("x-gitlab-event-uuid");
    case "gitea":
      return headers.get("x-gitea-delivery");
    case "forgejo":
      return headers.get("x-forgejo-delivery");
    case "generic": {
      const fromHeader = headers.get("x-agile-delivery-id") ?? headers.get("idempotency-key");
      if (fromHeader) return fromHeader;
      const id =
        typeof payload === "object" && payload !== null && !Array.isArray(payload) ? (payload as Record<string, unknown>).id : null;
      if ((typeof id === "string" && id.length > 0 && id.length <= 200) || (typeof id === "number" && Number.isFinite(id))) {
        return `payload:${id}`;
      }
      return null;
    }
  }
}
