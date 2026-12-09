import { describe, expect, it, vi } from "vitest";
import { createAtlassianClient } from "@/lib/import/sources/atlassian";

function response(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("Atlassian REST client", () => {
  it("only contacts the configured origin", async () => {
    const fetchImpl = vi.fn(async () => response(200, {}));
    const client = createAtlassianClient({ baseUrl: "https://jira.example.test", fetchImpl });
    await client.getJson("/rest/api/3/project/ENG");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await expect(client.getJson("https://evil.test/rest/api/3/project/ENG")).rejects.toThrow("Refusing to contact");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("sends basic auth without leaking the token", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => response(401, { errorMessages: ["invalid token supersecret"] }));
    const client = createAtlassianClient({
      baseUrl: "https://jira.example.test",
      email: "a@b.test",
      token: "supersecret",
      fetchImpl,
      attempts: 1,
    });
    await expect(client.getJson("/rest/api/3/me")).rejects.toThrow(/401/);
    const init = fetchImpl.mock.calls[0]?.[1];
    expect((init?.headers as Record<string, string> | undefined)?.authorization).toBe(
      `Basic ${Buffer.from("a@b.test:supersecret").toString("base64")}`,
    );
    await expect(client.getJson("/rest/api/3/me")).rejects.not.toThrow(/supersecret/);
  });

  it("retries 429 honouring Retry-After and gives up on 401", async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return response(429, {}, { "retry-after": "2" });
      if (calls === 2) return response(503, {});
      return response(200, { ok: true });
    });
    const client = createAtlassianClient({ baseUrl: "https://jira.example.test", fetchImpl, sleep: async (ms) => void sleeps.push(ms) });
    await expect(client.getJson("/rest/api/3/project/ENG")).resolves.toEqual({ ok: true });
    expect(sleeps).toEqual([2000, expect.any(Number)]);

    const denied = vi.fn(async () => response(401, {}));
    const strict = createAtlassianClient({ baseUrl: "https://jira.example.test", fetchImpl: denied, sleep: async () => undefined });
    await expect(strict.getJson("/rest/api/3/project/ENG")).rejects.toThrow(/401/);
    expect(denied).toHaveBeenCalledTimes(1);
  });

  it("returns attachment bytes", async () => {
    const fetchImpl = vi.fn(async () => new Response(Buffer.from("bytes"), { status: 200 }));
    const client = createAtlassianClient({ baseUrl: "https://jira.example.test", fetchImpl });
    const bytes = await client.getBytes("/rest/api/3/attachment/content/1");
    expect(Buffer.isBuffer(bytes)).toBe(true);
    expect(bytes.toString()).toBe("bytes");
  });
});
