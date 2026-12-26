import { isIP } from "node:net";
import { ValidationError } from "@/lib/errors";

/** A host's resolved addresses, as `dns.lookup(host, { all: true })` returns them. */
export type ResolvedAddress = { address: string; family: number };
export type Resolve = (hostname: string) => Promise<ResolvedAddress[]>;

export type UrlPolicyOptions = {
  allowPrivateNetwork: boolean;
  resolve: Resolve;
};

export type ValidatedUrl = { url: string; hostname: string; address: string; family: number };

type AddressClass = "public" | "private" | "blocked";

const BLOCKED_HOSTNAMES = new Set(["metadata.google.internal", "metadata", "instance-data"]);

function invalid(key: string): ValidationError {
  return new ValidationError({ key: `ai.url.${key}` });
}

function parseIPv4(address: string): [number, number, number, number] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (!octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255)) return null;
  return octets as [number, number, number, number];
}

/** Expands any textual IPv6 form (compressed, dotted tail, zone id) to eight 16-bit groups, or null. */
function ipv6Groups(address: string): number[] | null {
  let text = address.split("%")[0] ?? "";
  const dotted = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted?.[1] && dotted[2]) {
    const octets = parseIPv4(dotted[2]);
    if (!octets) return null;
    const [a, b, c, d] = octets;
    text = `${dotted[1]}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - (head.length + tail.length);
  if (missing < 0) return null;
  const groups = halves.length === 2 ? [...head, ...Array<string>(missing).fill("0"), ...tail] : head;
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.map((group) => Number.parseInt(group, 16));
}

/**
 * The IPv4 carried inside an IPv6 address, or null: IPv4-mapped `::ffff:0:0/96`,
 * IPv4-compatible `::/96`, IPv4-translated `::ffff:0:0:0/96`, NAT64
 * `64:ff9b::/96` and 6to4 `2002::/16`.
 */
function embeddedIpv4(groups: readonly number[]): string | null {
  const zero = (from: number, to: number) => groups.slice(from, to).every((group) => group === 0);
  const dotted = (high = 0, low = 0) => `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
  if (groups[0] === 0x2002) return dotted(groups[1], groups[2]);
  const mapped = zero(0, 5) && groups[5] === 0xffff;
  const compatible = zero(0, 6);
  const translated = zero(0, 4) && groups[4] === 0xffff && groups[5] === 0;
  const nat64 = groups[0] === 0x64 && groups[1] === 0xff9b && zero(2, 6);
  return mapped || compatible || translated || nat64 ? dotted(groups[6], groups[7]) : null;
}

/**
 * Public addresses may be called over HTTPS. Loopback and private ranges need
 * the deployment flag. Link-local/metadata, unspecified and multicast are always
 * blocked (metadata endpoints must stay unreachable even with the flag on).
 */
export function classifyAddress(address: string): AddressClass {
  const version = isIP(address);
  if (version === 4) {
    const octets = parseIPv4(address);
    if (!octets) return "blocked";
    const [a, b] = octets;
    if (a === 169 && b === 254) return "blocked"; // link-local, cloud metadata
    if (address === "100.100.100.200") return "blocked"; // Alibaba metadata
    if (a === 127) return "private"; // loopback
    if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return "private"; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return "private"; // carrier-grade NAT
    if (a === 0 || a >= 224) return "blocked"; // unspecified, multicast, reserved
    return "public";
  }
  if (version === 6) {
    const groups = ipv6Groups(address.toLowerCase());
    if (!groups) return "blocked";
    const first = groups[0] ?? 0;
    if (groups.slice(0, 7).every((group) => group === 0)) {
      if (groups[7] === 0) return "blocked"; // unspecified
      if (groups[7] === 1) return "private"; // loopback
    }
    // Transition forms reach the embedded IPv4, so classify that address
    // instead of treating the literal as public.
    const embedded = embeddedIpv4(groups);
    if (embedded) return classifyAddress(embedded);
    if (first === 0xfd00 && groups[1] === 0x0ec2 && groups.slice(2, 7).every((group) => group === 0) && groups[7] === 0x254) {
      return "blocked"; // AWS IMDSv6
    }
    if ((first & 0xffc0) === 0xfe80) return "blocked"; // fe80::/10 link-local
    if ((first & 0xfe00) === 0xfc00) return "private"; // unique local
    if ((first & 0xff00) === 0xff00) return "blocked"; // multicast
    return "public";
  }
  return "blocked";
}

/**
 * Validates a workspace-configured AI base URL and returns the pinned address the
 * client must connect to. Redirects are never followed by the caller.
 */
export async function validateAiBaseUrl(raw: string, options: UrlPolicyOptions): Promise<ValidatedUrl> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw invalid("invalid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw invalid("scheme");
  if (url.username || url.password) throw invalid("userinfo");
  if (url.search) throw invalid("query");
  if (url.hash) throw invalid("fragment");
  if (!url.hostname) throw invalid("host");

  const hostname = url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "")
    .toLowerCase();
  if (!hostname) throw invalid("host");
  const pathname = url.pathname.replace(/\/+$/, "");
  if (pathname.endsWith("/chat/completions")) throw invalid("endpoint");
  if (BLOCKED_HOSTNAMES.has(hostname)) throw invalid("blocked");

  const addresses = await options.resolve(hostname).catch(() => [] as ResolvedAddress[]);
  if (addresses.length === 0) throw invalid("unresolved");

  const classes = addresses.map((entry) => classifyAddress(entry.address));
  if (classes.includes("blocked")) throw invalid("blocked");
  const hasPrivate = classes.includes("private");
  const hasPublic = classes.includes("public");
  // A host that resolves to both is ambiguous and could be rebound: always reject.
  if (hasPrivate && hasPublic) throw invalid("blocked");
  if (hasPrivate && !options.allowPrivateNetwork) throw invalid("privateNetwork");
  if (url.protocol === "http:" && !hasPrivate) throw invalid("cleartextPublic");

  const pinned = addresses[0];
  if (!pinned) throw invalid("unresolved");
  return { url: url.toString().replace(/\/+$/, ""), hostname, address: pinned.address, family: pinned.family };
}
