import { describe, expect, it } from "vitest";
import { classifyAddress, type Resolve, type ResolvedAddress, validateAiBaseUrl } from "@/lib/ai/url-policy";
import type { ValidationError } from "@/lib/errors";

const PUBLIC: ResolvedAddress[] = [{ address: "93.184.216.34", family: 4 }];
const LOOPBACK: ResolvedAddress[] = [{ address: "127.0.0.1", family: 4 }];
const V6_LOOPBACK: ResolvedAddress[] = [{ address: "::1", family: 6 }];
const PRIVATE: ResolvedAddress[] = [{ address: "192.168.1.5", family: 4 }];
const METADATA: ResolvedAddress[] = [{ address: "169.254.169.254", family: 4 }];

async function attempt(raw: string, allowPrivateNetwork: boolean, addresses: ResolvedAddress[] = PUBLIC) {
  const resolve: Resolve = async () => addresses;
  try {
    const result = await validateAiBaseUrl(raw, { allowPrivateNetwork, resolve });
    return { ok: true as const, result };
  } catch (error) {
    return { ok: false as const, key: (error as ValidationError).key };
  }
}

describe("validateAiBaseUrl matrix (Appendix A)", () => {
  it("allows public HTTPS in both modes and keeps port and path", async () => {
    for (const flag of [false, true]) {
      expect((await attempt("https://api.openai.com/v1", flag)).ok).toBe(true);
      const kept = await attempt("https://example.test:8443/openai/", flag);
      expect(kept.ok && kept.result.url).toBe("https://example.test:8443/openai");
    }
  });

  it("rejects cleartext HTTP to the public internet in both modes", async () => {
    for (const flag of [false, true]) expect((await attempt("http://api.openai.com/v1", flag)).ok).toBe(false);
  });

  it("needs the flag for loopback and private targets, over HTTP and HTTPS", async () => {
    for (const [raw, addresses] of [
      ["http://localhost:11434/v1", LOOPBACK],
      ["http://127.0.0.1:8080/v1", LOOPBACK],
      ["https://localhost:8443", LOOPBACK],
      ["http://192.168.1.5:1234/v1", PRIVATE],
      ["https://10.0.0.10/v1", [{ address: "10.0.0.10", family: 4 }]],
      ["http://[::1]:11434/v1", V6_LOOPBACK],
      ["http://0x7f.1", LOOPBACK],
    ] as const) {
      expect((await attempt(raw, false, [...addresses])).ok).toBe(false);
      expect((await attempt(raw, true, [...addresses])).ok).toBe(true);
    }
  });

  it("always blocks metadata, link-local, unspecified and mapped addresses", async () => {
    for (const flag of [false, true]) {
      expect((await attempt("https://169.254.169.254/latest/meta-data", flag, METADATA)).ok).toBe(false);
      expect((await attempt("http://metadata.google.internal", flag)).ok).toBe(false);
      expect((await attempt("http://[::ffff:169.254.169.254]/", flag, [{ address: "::ffff:169.254.169.254", family: 6 }])).ok).toBe(false);
      expect((await attempt("https://100.100.100.200", flag, [{ address: "100.100.100.200", family: 4 }])).ok).toBe(false);
      expect((await attempt("https://[fd00:ec2::254]", flag, [{ address: "fd00:ec2::254", family: 6 }])).ok).toBe(false);
      expect((await attempt("https://0.0.0.0", flag, [{ address: "0.0.0.0", family: 4 }])).ok).toBe(false);
    }
  });

  it("rejects a host that resolves to both public and private addresses", async () => {
    const mixed: ResolvedAddress[] = [...PUBLIC, ...LOOPBACK];
    for (const flag of [false, true]) expect((await attempt("https://example.test/v1", flag, mixed)).ok).toBe(false);
  });

  it("rejects malformed URLs and non-root endpoints", async () => {
    for (const raw of [
      "https://user:pass@example.test",
      "https://example.test/v1?key=x",
      "https://example.test/v1#x",
      "https://example.test/v1/chat/completions",
      "ftp://example.test",
      "file:///etc/passwd",
      "not a url",
    ]) {
      expect((await attempt(raw, true)).ok).toBe(false);
    }
  });

  it("normalises the hostname and returns the pinned address", async () => {
    let calls = 0;
    const result = await validateAiBaseUrl("https://Example.Test./v1/", {
      allowPrivateNetwork: false,
      resolve: async (hostname) => {
        calls += 1;
        expect(hostname).toBe("example.test");
        return PUBLIC;
      },
    });
    expect(calls).toBe(1);
    expect(result).toMatchObject({ hostname: "example.test", address: "93.184.216.34", family: 4 });
  });

  it("classifies addresses", () => {
    expect(classifyAddress("127.0.0.1")).toBe("private");
    expect(classifyAddress("10.1.2.3")).toBe("private");
    expect(classifyAddress("169.254.169.254")).toBe("blocked");
    expect(classifyAddress("::1")).toBe("private");
    expect(classifyAddress("fd00::1")).toBe("private");
    expect(classifyAddress("fe80::1")).toBe("blocked");
    expect(classifyAddress("93.184.216.34")).toBe("public");
    expect(classifyAddress("::ffff:127.0.0.1")).toBe("private");
    // Hex-mapped and NAT64 embeddings classify by the embedded IPv4.
    expect(classifyAddress("::ffff:7f00:1")).toBe("private");
    expect(classifyAddress("::ffff:a9fe:a9fe")).toBe("blocked");
    expect(classifyAddress("64:ff9b::7f00:1")).toBe("private");
    expect(classifyAddress("64:ff9b::808:808")).toBe("public");
  });
});
