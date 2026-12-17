import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { classifyAddress, type Resolve } from "@/lib/ai/url-policy";
import { env } from "@/lib/env";
import { ValidationError } from "@/lib/errors";

/**
 * Open Graph link embeds: fetches a public page server-side and extracts its
 * preview metadata for an editor embed card. The URL is validated and DNS is
 * pinned exactly like the AI client (`lib/ai/url-policy.ts`): every redirect
 * hop is re-validated, private/loopback targets need the deployment flag, and
 * link-local/metadata addresses are always blocked.
 */

export type LinkEmbedData = { url: string; title: string; description: string; image: string | null };

export type FetchLinkEmbedOptions = {
  allowPrivateNetwork?: boolean;
  resolve?: Resolve;
};

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 5000;
const MAX_REDIRECTS = 3;
const BLOCKED_HOSTNAMES = new Set(["metadata.google.internal", "metadata", "instance-data"]);

const defaultResolve: Resolve = async (hostname) => lookup(hostname, { all: true });

type ValidatedTarget = { url: string; hostname: string; address: string; family: number };

function fail(): never {
  throw new ValidationError("This link could not be fetched");
}

async function validateTarget(raw: string, allowPrivateNetwork: boolean, resolve: Resolve): Promise<ValidatedTarget> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    fail();
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") fail();
  if (url.username || url.password) fail();
  const hostname = url.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname)) fail();
  url.hash = "";
  let addresses: Awaited<ReturnType<Resolve>>;
  try {
    addresses = await resolve(hostname);
  } catch {
    fail();
  }
  if (!addresses.length) fail();
  for (const { address } of addresses) {
    const cls = classifyAddress(address);
    if (cls === "blocked") fail();
    if (cls === "private" && !allowPrivateNetwork) fail();
  }
  const first = addresses[0] as { address: string; family: number };
  return { url: url.toString(), hostname, address: first.address, family: first.family };
}

function pinnedLookup(target: ValidatedTarget) {
  return (
    _hostname: string,
    options: { all?: boolean },
    callback: (err: NodeJS.ErrnoException | null, address: string | { address: string; family: number }[], family?: number) => void,
  ) => {
    if (options.all) callback(null, [{ address: target.address, family: target.family }]);
    else callback(null, target.address, target.family);
  };
}

function fetchOnce(target: ValidatedTarget): Promise<{ status: number; location: string | null; body: string }> {
  return new Promise((resolvePromise, reject) => {
    const url = new URL(target.url);
    const transport = url.protocol === "https:" ? https : http;
    const request = transport.request(
      {
        hostname: target.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: { accept: "text/html", "user-agent": "AgileLinkEmbed/1.0" },
        lookup: pinnedLookup(target),
        timeout: TIMEOUT_MS,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            request.destroy(new Error("oversized"));
            return;
          }
          chunks.push(chunk);
        });
        response.on("end", () =>
          resolvePromise({
            status: response.statusCode ?? 0,
            location: typeof response.headers.location === "string" ? response.headers.location : null,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
        response.on("error", reject);
      },
    );
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
    request.end();
  });
}

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code)))
    .trim();
}

function metaContent(html: string, names: string[]): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const attrs = new Map<string, string>();
    for (const match of tag.matchAll(/([\w:-]+)\s*=\s*["']([^"']*)["']/g)) {
      if (match[1] && match[2] !== undefined) attrs.set(match[1].toLowerCase(), match[2]);
    }
    const key = (attrs.get("property") ?? attrs.get("name") ?? "").toLowerCase();
    if (names.includes(key)) {
      const content = decodeEntities(attrs.get("content") ?? "");
      if (content) return content;
    }
  }
  return null;
}

/** Extracts embed metadata from an HTML page. Pure; `finalUrl` is the post-redirect URL. */
export function parseLinkEmbedHtml(html: string, finalUrl: string): LinkEmbedData {
  let hostname = "";
  try {
    hostname = new URL(finalUrl).hostname;
  } catch {
    // finalUrl was validated by the caller; hostname only backs the title fallback.
  }
  const titleTag = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1];
  const title = decodeEntities(metaContent(html, ["og:title", "twitter:title"]) ?? titleTag ?? "") || hostname;
  const description = decodeEntities(metaContent(html, ["og:description", "twitter:description", "description"]) ?? "");
  let image: string | null = null;
  const rawImage = metaContent(html, ["og:image", "twitter:image"]);
  if (rawImage) {
    try {
      const resolved = new URL(rawImage, finalUrl);
      // The stored image must satisfy the same cap the validator enforces.
      if ((resolved.protocol === "http:" || resolved.protocol === "https:") && resolved.toString().length <= 2048) {
        image = resolved.toString();
      }
    } catch {
      image = null;
    }
  }
  return {
    url: finalUrl,
    title: title.slice(0, 300),
    description: description.slice(0, 1000),
    image,
  };
}

/** Fetches Open Graph metadata for a URL, following at most 3 validated redirects. */
export async function fetchLinkEmbed(rawUrl: string, options: FetchLinkEmbedOptions = {}): Promise<LinkEmbedData> {
  const allowPrivateNetwork = options.allowPrivateNetwork ?? env.LINK_EMBED_ALLOW_PRIVATE_NETWORK;
  const resolve = options.resolve ?? defaultResolve;
  let current = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const target = await validateTarget(current, allowPrivateNetwork, resolve);
    let result: Awaited<ReturnType<typeof fetchOnce>>;
    try {
      result = await fetchOnce(target);
    } catch {
      fail();
    }
    if (result.status >= 300 && result.status < 400 && result.location) {
      if (hop === MAX_REDIRECTS) fail();
      current = new URL(result.location, target.url).toString();
      continue;
    }
    if (result.status !== 200) fail();
    return parseLinkEmbedHtml(result.body, target.url);
  }
  return fail();
}
