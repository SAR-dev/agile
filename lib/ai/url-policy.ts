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

/**
 * Public addresses may be called over HTTPS. Loopback and private ranges need
 * the deployment flag. Link-local/metadata, unspecified and multicast are always
 * blocked (metadata endpoints must stay unreachable even with the flag on).
 */
/** Extracts the embedded IPv4 from `::ffff:a.b.c.d` hex form and NAT64 `64:ff9b::/96`, or null. */
function embeddedIpv4(address: string): string | null {
  // Expand :: compression to eight 16-bit groups; bail on anything unusual.
  const hasCompression = address.includes("::");
  const halves = address.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const tail = halves[1] ? halves[1].split(":").filter(Boolean) : [];
  const missing = 8 - (head.length + tail.length);
  if (hasCompression && missing < 0) return null;
  const groups = [...head, ...Array(Math.max(missing, 0)).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  const nums = groups.map((g) => parseInt(g, 16));
  const isMapped = nums.slice(0, 5).every((n) => n === 0) && nums[5] === 0xffff;
  const isNat64 = nums[0] === 0x64 && nums[1] === 0xff9b && nums.slice(2, 6).every((n) => n === 0);
  if (!isMapped && !isNat64) return null;
  return `${nums[6] >> 8}.${nums[6] & 0xff}.${nums[7] >> 8}.${nums[7] & 0xff}`;
}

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
    const lower = address.toLowerCase();
    if (lower === "::") return "blocked";
    if (lower === "::1") return "private";
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower);
    if (mapped?.[1]) return classifyAddress(mapped[1]);
    // Hex-mapped (`::ffff:7f00:1`) and NAT64 (`64:ff9b::a9fe:a9fe`) forms
    // embed an IPv4 in the low 32 bits; classify that address instead of
    // treating the literal as public.
    const embedded = embeddedIpv4(lower);
    if (embedded) return classifyAddress(embedded);
    if (lower === "fd00:ec2::254") return "blocked"; // AWS IMDSv6
    if (/^fe[89ab]/.test(lower)) return "blocked"; // fe80::/10 link-local
    if (/^f[cd]/.test(lower)) return "private"; // unique local
    if (lower.startsWith("ff")) return "blocked"; // multicast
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
