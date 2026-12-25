import { describe, expect, it } from "vitest";
import { classifyAddress } from "@/lib/ai/url-policy";
import { checkIpRateLimit, UNKNOWN_IP } from "@/lib/auth/rate-limit";
import { RateLimitError } from "@/lib/errors";

describe("A2: IPv6 transition forms", () => {
  it.each([
    ["::127.0.0.1", "private"],
    ["::7f00:1", "private"],
    ["::a9fe:a9fe", "blocked"],
    ["::ffff:0:169.254.169.254", "blocked"],
    ["::ffff:0:a00:1", "private"],
    ["2002:7f00:1::", "private"],
    ["2002:a9fe:a9fe::1", "blocked"],
    ["2002:808:808::1", "public"],
    ["0:0:0:0:0:0:0:1", "private"],
    ["0:0:0:0:0:0:0:0", "blocked"],
    ["fd00:0ec2:0:0:0:0:0:254", "blocked"],
    ["fe80::1%eth0", "blocked"],
    ["2606:4700:4700::1111", "public"],
  ])("classifies %s as %s", (address, expected) => {
    expect(classifyAddress(address)).toBe(expected);
  });
});

describe("S5: per-address limits", () => {
  it("skips the shared bucket when the address is unknown, and limits a known one", async () => {
    for (let index = 0; index < 3; index += 1) await checkIpRateLimit("s5-test", UNKNOWN_IP, 1, 60_000);
    const ip = "203.0.113.99";
    const prefix = `s5-known-${Date.now()}`;
    await checkIpRateLimit(prefix, ip, 1, 60_000);
    await expect(checkIpRateLimit(prefix, ip, 1, 60_000)).rejects.toThrow(RateLimitError);
  });
});
