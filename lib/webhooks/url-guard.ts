import { lookup } from "node:dns/promises";
import { classifyAddress } from "@/lib/ai/url-policy";
import { ValidationError } from "@/lib/errors";

export type ValidatedWebhookUrl = { url: string; hostname: string; address: string; family: number };

/**
 * SSRF guard for webhook target URLs (workspace-configured, like AI base
 * URLs): scheme allowlist, DNS resolution with private/reserved range
 * classification, https required for public targets. Returns the pinned
 * address the delivery must connect to (never re-resolving: that closes the
 * DNS-rebinding race between validation and connection). Redirects are never
 * followed by the caller. Private targets additionally need the flag.
 */
export async function validateWebhookUrl(raw: string, allowPrivateNetwork: boolean): Promise<ValidatedWebhookUrl> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new ValidationError("Invalid webhook URL", { url: "invalid" });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new ValidationError("Webhook URL must be http or https", { url: "invalid" });
  if (url.username || url.password) throw new ValidationError("Webhook URL must not contain credentials", { url: "invalid" });
  const hostname = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  if (!hostname) throw new ValidationError("Invalid webhook URL", { url: "invalid" });

  const addresses = await lookup(hostname, { all: true }).catch(() => []);
  if (addresses.length === 0) throw new ValidationError("Webhook URL does not resolve", { url: "unresolved" });
  const classes = addresses.map((entry) => classifyAddress(entry.address));
  if (classes.includes("blocked")) throw new ValidationError("Webhook URL resolves to a blocked address", { url: "blocked" });
  const hasPrivate = classes.includes("private");
  const hasPublic = classes.includes("public");
  if (hasPrivate && hasPublic) throw new ValidationError("Webhook URL resolves to mixed addresses", { url: "blocked" });
  if (hasPrivate && !allowPrivateNetwork) {
    throw new ValidationError("Webhook URL resolves to a private address; set AI_ALLOW_PRIVATE_NETWORK=1 to allow it", {
      url: "privateNetwork",
    });
  }
  if (url.protocol === "http:" && !hasPrivate) throw new ValidationError("Public webhook URLs must use https", { url: "cleartextPublic" });
  const pinned = addresses[0];
  if (!pinned) throw new ValidationError("Webhook URL does not resolve", { url: "unresolved" });
  return { url: url.toString(), hostname, address: pinned.address, family: pinned.family };
}
