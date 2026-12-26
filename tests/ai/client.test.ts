import { afterEach, describe, expect, it } from "vitest";
import { chatCompletion, testConnection } from "@/lib/ai/client";
import type { Resolve } from "@/lib/ai/url-policy";
import { RateLimitError, UpstreamError, ValidationError } from "@/lib/errors";
import { completion, type MockAiServer, startMockAiServer } from "./mock-ai-server";

const KEY = "sk-test-secret-0123456789";
const resolveLocal: Resolve = async () => [{ address: "127.0.0.1", family: 4 }];

let server: MockAiServer | null = null;

afterEach(async () => {
  await server?.close();
  server = null;
});

async function start(reply?: Parameters<typeof startMockAiServer>[0]): Promise<MockAiServer> {
  server = await startMockAiServer(reply);
  return server;
}

function call(overrides: Partial<Parameters<typeof chatCompletion>[0]> = {}) {
  if (!server) throw new Error("start a server first");
  return chatCompletion({
    baseUrl: server.url,
    apiKey: KEY,
    model: "test-model",
    messages: [
      { role: "system", content: "Be brief." },
      { role: "user", content: "Hello" },
    ],
    maxTokens: 12,
    allowPrivateNetwork: true,
    resolve: resolveLocal,
    ...overrides,
  });
}

async function failure(promise: Promise<unknown>): Promise<Error & { key?: string }> {
  try {
    await promise;
    throw new Error("expected the call to fail");
  } catch (error) {
    return error as Error & { key?: string };
  }
}

describe("chatCompletion", () => {
  it("sends the documented request shape and returns string content", async () => {
    const mock = await start(() => ({ body: completion("  Hello there  ") }));
    const result = await call();
    expect(result).toEqual({ text: "Hello there", status: 200 });

    const request = mock.requests[0];
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe("/v1/chat/completions");
    expect(request?.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(request?.headers["content-type"]).toBe("application/json");
    expect(JSON.parse(request?.body ?? "{}")).toEqual({
      model: "test-model",
      messages: [
        { role: "system", content: "Be brief." },
        { role: "user", content: "Hello" },
      ],
      max_tokens: 12,
      stream: false,
    });
  });

  it("accepts array content and omits Authorization when there is no key", async () => {
    const mock = await start(() => ({ body: completion([{ text: "Hel" }, { text: "lo" }]) }));
    expect((await call({ apiKey: null })).text).toBe("Hello");
    expect(mock.requests[0]?.headers.authorization).toBeUndefined();
  });

  it("maps provider statuses to our errors", async () => {
    const cases: [number, string, string][] = [
      [401, "ai.rejectedCredentials", "ValidationError"],
      [403, "ai.rejectedCredentials", "ValidationError"],
      [404, "ai.notFound", "ValidationError"],
      [400, "ai.badRequest", "ValidationError"],
      [429, "ai.rateLimited", "RateLimitError"],
      [500, "ai.unavailable", "UpstreamError"],
    ];
    for (const [status, key, kind] of cases) {
      await server?.close();
      await start(() => ({ status, body: JSON.stringify({ error: { message: "provider says no" } }) }));
      const error = await failure(call());
      expect(error.key).toBe(key);
      expect(error.constructor.name).toBe(kind);
      expect(error.message).not.toContain(KEY);
    }
  });

  it("maps a context-length 400 to tooLong", async () => {
    await start(() => ({ status: 400, body: JSON.stringify({ error: { message: "maximum context length exceeded" } }) }));
    expect((await failure(call())).key).toBe("ai.tooLong");
  });

  it("maps 429 to RateLimitError", async () => {
    await start(() => ({ status: 429 }));
    expect(await failure(call())).toBeInstanceOf(RateLimitError);
  });

  it("never follows redirects", async () => {
    const mock = await start(() => ({ status: 302, headers: { location: "/v1/chat/completions" } }));
    const error = await failure(call());
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.key).toBe("ai.redirected");
    expect(mock.requests).toHaveLength(1);
  });

  it("times out a slow provider", async () => {
    await start(() => ({ delayMs: 200, body: completion("late") }));
    expect((await failure(call({ timeoutMs: 50 }))).key).toBe("ai.timeout");
  });

  it("aborts an oversized body", async () => {
    await start(() => ({ body: completion("x".repeat(2 * 1024 * 1024)) }));
    expect((await failure(call())).key).toBe("ai.badResponse");
  });

  it("rejects invalid JSON and empty content", async () => {
    await start(() => ({ body: "not json" }));
    expect((await failure(call())).key).toBe("ai.badResponse");
    await server?.close();
    await start(() => ({ body: completion("   ") }));
    expect((await failure(call())).key).toBe("ai.badResponse");
  });

  it("rejects a blocked target before making a request", async () => {
    const mock = await start();
    const error = await failure(
      call({ baseUrl: "http://169.254.169.254/v1", resolve: async () => [{ address: "169.254.169.254", family: 4 }] }),
    );
    expect(error).toBeInstanceOf(ValidationError);
    expect(mock.requests).toHaveLength(0);
  });

  it("keeps the key out of every error", async () => {
    await start(() => ({ status: 500 }));
    const error = await failure(call());
    expect(JSON.stringify({ message: error.message, key: error.key })).not.toContain(KEY);
  });
});

describe("testConnection", () => {
  const run = () => testConnection({ baseUrl: server?.url ?? "", model: "test-model", allowPrivateNetwork: true, resolve: resolveLocal });

  it("passes when a reasoning model returns no text", async () => {
    await start(() => ({ body: completion(null) }));
    await expect(run()).resolves.toEqual({ status: 200 });
  });

  it("fails on a 200 that is not a chat completion", async () => {
    await start(() => ({ body: JSON.stringify({ ok: true }) }));
    expect((await failure(run())).key).toBe("ai.badResponse");
  });
});
