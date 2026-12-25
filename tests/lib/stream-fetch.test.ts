// @vitest-environment node
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStreamFetch, streamFetch } from "@/lib/ai/stream-fetch";
import { RateLimitError, UpstreamError, ValidationError } from "@/lib/errors";

let server: Server;
let baseUrl: string;
let redirectHits = 0;
let lastHeaders: IncomingHttpHeaders = {};
let lastBody = "";
let cancelObserved: Promise<void> = Promise.resolve();
let resolveCancel: (() => void) | null = null;

function parseSseEvents(raw: string): string[] {
  return raw
    .split("\n\n")
    .map((block) => block.trim())
    .filter((block) => block.startsWith("data:"))
    .map((block) => block.slice(5).trim());
}

async function expectError(promise: Promise<unknown>): Promise<Error & { key?: string }> {
  try {
    await promise;
  } catch (error) {
    return error as Error & { key?: string };
  }
  throw new Error("Expected promise to reject");
}

beforeAll(async () => {
  server = createServer((req, res) => {
    lastHeaders = req.headers;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      lastBody = Buffer.concat(chunks).toString("utf8");

      if (req.url === "/v1/chat/completions" || req.url === "/json") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ choices: [{ message: { content: "hello from json" } }] }));
        return;
      }
      if (req.url === "/json-length") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ choices: [{ message: { content: "cut off" }, finish_reason: "length" }] }));
        return;
      }
      if (req.url === "/json-parts") {
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: [
                    { type: "text", text: "part 1 " },
                    { type: "text", text: "part 2" },
                  ],
                },
              },
            ],
          }),
        );
        return;
      }
      if (req.url === "/json-invalid") {
        res.setHeader("Content-Type", "application/json");
        res.end("not json at all");
        return;
      }
      if (req.url === "/json-missing-choices") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (req.url === "/sse") {
        res.writeHead(200, {
          "Content-Type": "Text/Event-Stream; charset=utf-8",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });
        res.write('data: {"choices":[{"delta":{"content":"hi"},"finish_reason":null}]}\n\n');
        res.write('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n');
        res.write("data: [DONE]\n\n");
        res.end();
        return;
      }
      if (req.url === "/sse-utf8-split") {
        res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8" });
        const frame = Buffer.from('data: {"choices":[{"delta":{"content":"こんにちは"},"finish_reason":null}]}\n\n', "utf8");
        const kanjiIdx = frame.indexOf(Buffer.from("こ", "utf8"));
        // Split right inside the 3-byte UTF-8 sequence for "こ".
        res.write(frame.subarray(0, kanjiIdx + 1));
        setTimeout(() => {
          res.write(frame.subarray(kanjiIdx + 1));
          res.write('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n');
          res.write("data: [DONE]\n\n");
          res.end();
        }, 15);
        return;
      }
      if (req.url === "/sse-oversized") {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write(`data: ${"a".repeat(200)}\n\n`);
        res.end();
        return;
      }
      if (req.url === "/sse-drop") {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write('data: {"choices":[{"delta":{"content":"partial"},"finish_reason":null}]}\n\n');
        setTimeout(() => {
          res.socket?.destroy();
        }, 15);
        return;
      }
      if (req.url === "/sse-hang-mid") {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write('data: {"choices":[{"delta":{"content":"start"},"finish_reason":null}]}\n\n');
        req.on("close", () => resolveCancel?.());
        return;
      }
      if (req.url === "/hang-before-headers") {
        req.on("close", () => resolveCancel?.());
        return;
      }
      if (req.url === "/json-hang-mid") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.write('{"choices":');
        req.on("close", () => resolveCancel?.());
        return;
      }
      if (req.url === "/redirect") {
        redirectHits += 1;
        res.statusCode = 302;
        res.setHeader("Location", `${baseUrl}/json`);
        res.end();
        return;
      }
      if (req.url?.startsWith("/status/")) {
        const code = Number(req.url.slice("/status/".length));
        res.statusCode = code;
        const message = code === 400 ? "provider secret bad request" : "super-secret-provider-detail";
        res.end(JSON.stringify({ error: { message } }));
        return;
      }
      if (req.url === "/status-context-length") {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: { message: "maximum context length exceeded" } }));
        return;
      }
      if (req.url === "/status-401-huge") {
        res.statusCode = 401;
        res.end("x".repeat(200_000));
        return;
      }
      if (req.url === "/oversized") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ choices: [{ message: { content: "x".repeat(2_000_000) } }] }));
        return;
      }
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("streamFetch", () => {
  it("turns a plain JSON reply into valid SSE events and preserves finish_reason", async () => {
    const response = await streamFetch(`${baseUrl}/json`, { method: "POST", body: "{}" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const events = parseSseEvents(await response.text());
    expect(events).toHaveLength(3);
    expect(JSON.parse(events[0] ?? "{}").choices[0].delta.content).toBe("hello from json");
    expect(JSON.parse(events[0] ?? "{}").choices[0].finish_reason).toBeNull();
    expect(JSON.parse(events[1] ?? "{}").choices[0].finish_reason).toBe("stop");
    expect(events[2]).toBe("[DONE]");

    const lengthResponse = await streamFetch(`${baseUrl}/json-length`, { method: "POST", body: "{}" });
    const lengthEvents = parseSseEvents(await lengthResponse.text());
    expect(JSON.parse(lengthEvents[1] ?? "{}").choices[0].finish_reason).toBe("length");

    const partsResponse = await streamFetch(`${baseUrl}/json-parts`, { method: "POST", body: "{}" });
    const partsEvents = parseSseEvents(await partsResponse.text());
    expect(JSON.parse(partsEvents[0] ?? "{}").choices[0].delta.content).toBe("part 1 part 2");
  });

  it("rejects malformed JSON or invalid completion shapes with ai.badResponse", async () => {
    const malformed = await expectError(streamFetch(`${baseUrl}/json-invalid`, { method: "POST", body: "{}" }));
    expect(malformed).toBeInstanceOf(UpstreamError);
    expect(malformed.key).toBe("ai.badResponse");

    const missing = await expectError(streamFetch(`${baseUrl}/json-missing-choices`, { method: "POST", body: "{}" }));
    expect(missing).toBeInstanceOf(UpstreamError);
    expect(missing.key).toBe("ai.badResponse");
  });

  it("passes SSE streams through cleanly and preserves split UTF-8 characters", async () => {
    const response = await streamFetch(`${baseUrl}/sse`, { method: "POST", body: "{}" });
    expect(response.headers.get("connection")).toBeNull();
    expect(response.headers.get("transfer-encoding")).toBeNull();
    const events = parseSseEvents(await response.text());
    expect(JSON.parse(events[0] ?? "{}").choices[0].delta.content).toBe("hi");
    expect(JSON.parse(events[1] ?? "{}").choices[0].finish_reason).toBe("stop");

    const split = await streamFetch(`${baseUrl}/sse-utf8-split`, { method: "POST", body: "{}" });
    const reader = split.body?.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const splitEvents = parseSseEvents(text);
    expect(JSON.parse(splitEvents[0] ?? "{}").choices[0].delta.content).toBe("こんにちは");
  });

  it("enforces the URL policy before making a request", async () => {
    const strictFetch = createStreamFetch({
      allowPrivateNetwork: false,
      resolve: async () => [{ address: "127.0.0.1", family: 4 }],
    });
    const priv = await expectError(strictFetch(`${baseUrl}/v1/chat/completions`, { method: "POST", body: "{}" }));
    expect(priv).toBeInstanceOf(ValidationError);
    expect(priv.key).toBe("ai.url.privateNetwork");

    const metadataFetch = createStreamFetch({
      allowPrivateNetwork: true,
      resolve: async () => [{ address: "169.254.169.254", family: 4 }],
    });
    const meta = await expectError(metadataFetch("http://169.254.169.254/v1/chat/completions", { method: "POST", body: "{}" }));
    expect(meta.key).toBe("ai.url.blocked");

    const queryErr = await expectError(streamFetch(`${baseUrl}/v1/chat/completions?foo=bar`, { method: "POST", body: "{}" }));
    expect(queryErr.key).toBe("ai.url.query");
  });

  it("never follows redirects", async () => {
    redirectHits = 0;
    const error = await expectError(streamFetch(`${baseUrl}/redirect`, { method: "POST", body: "{}" }));
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.key).toBe("ai.redirected");
    expect(redirectHits).toBe(1);
  });

  it("maps non-2xx statuses to typed errors without leaking provider bodies", async () => {
    const cases: [string, string, abstract new (...args: never[]) => Error][] = [
      ["/status/400", "ai.badRequest", ValidationError],
      ["/status-context-length", "ai.tooLong", ValidationError],
      ["/status/401", "ai.rejectedCredentials", ValidationError],
      ["/status/403", "ai.rejectedCredentials", ValidationError],
      ["/status/404", "ai.notFound", ValidationError],
      ["/status/429", "ai.rateLimited", RateLimitError],
      ["/status/500", "ai.unavailable", UpstreamError],
      ["/status-401-huge", "ai.rejectedCredentials", ValidationError],
    ];
    for (const [path, key, cls] of cases) {
      const error = await expectError(streamFetch(`${baseUrl}${path}`, { method: "POST", body: "{}" }));
      expect(error).toBeInstanceOf(cls);
      expect(error.key).toBe(key);
      expect(error.message).not.toContain("super-secret-provider-detail");
    }
  });

  it("enforces the byte limit for both JSON replies and SSE streams", async () => {
    const jsonError = await expectError(streamFetch(`${baseUrl}/oversized`, { method: "POST", body: "{}" }));
    expect(jsonError).toBeInstanceOf(UpstreamError);
    expect(jsonError.key).toBe("ai.badResponse");

    const smallFetch = createStreamFetch({ maxResponseBytes: 64 });
    const response = await smallFetch(`${baseUrl}/sse-oversized`, { method: "POST", body: "{}" });
    const streamError = await expectError(response.text());
    expect(streamError).toBeInstanceOf(UpstreamError);
    expect(streamError.key).toBe("ai.badResponse");
  });

  it("times out before headers, mid-SSE stream, and mid-JSON body", async () => {
    const fastTimeout = createStreamFetch({ idleTimeoutMs: 60 });

    const beforeHeaders = await expectError(fastTimeout(`${baseUrl}/hang-before-headers`, { method: "POST", body: "{}" }));
    expect(beforeHeaders).toBeInstanceOf(UpstreamError);
    expect(beforeHeaders.key).toBe("ai.timeout");

    const midJson = await expectError(fastTimeout(`${baseUrl}/json-hang-mid`, { method: "POST", body: "{}" }));
    expect(midJson).toBeInstanceOf(UpstreamError);
    expect(midJson.key).toBe("ai.timeout");

    const sseResponse = await fastTimeout(`${baseUrl}/sse-hang-mid`, { method: "POST", body: "{}" });
    const midSse = await expectError(sseResponse.text());
    expect(midSse).toBeInstanceOf(UpstreamError);
    expect(midSse.key).toBe("ai.timeout");
  });

  it("maps mid-reply disconnects to ai.unreachable", async () => {
    const response = await streamFetch(`${baseUrl}/sse-drop`, { method: "POST", body: "{}" });
    const error = await expectError(response.text());
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.key).toBe("ai.unreachable");
  });

  it("honours already-aborted signals, mid-stream abort, and reader cancellation", async () => {
    const preAborted = new AbortController();
    preAborted.abort();
    const preError = await expectError(streamFetch(`${baseUrl}/json`, { method: "POST", body: "{}", signal: preAborted.signal }));
    expect(preError.name).toBe("AbortError");

    const midController = new AbortController();
    const sseResponse = await streamFetch(`${baseUrl}/sse-hang-mid`, {
      method: "POST",
      body: "{}",
      signal: midController.signal,
    });
    const reader = sseResponse.body?.getReader();
    expect((await reader?.read())?.done).toBe(false);
    midController.abort();
    if (!reader) throw new Error("Expected response body reader");
    const abortError = await expectError(reader.read());
    expect(abortError.name).toBe("AbortError");

    cancelObserved = new Promise<void>((resolve) => {
      resolveCancel = resolve;
    });
    const cancelResponse = await streamFetch(`${baseUrl}/sse-hang-mid`, { method: "POST", body: "{}" });
    const cancelReader = cancelResponse.body?.getReader();
    expect((await cancelReader?.read())?.done).toBe(false);
    await cancelReader?.cancel();
    await cancelObserved;
  });

  it("normalizes Request inputs, header casing, tuple headers, and Uint8Array bodies", async () => {
    const request = new Request(`${baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: [
        ["Content-Type", "application/json"],
        ["X-Test", "one"],
      ],
      body: new TextEncoder().encode(JSON.stringify({ ok: true })),
    });
    const response = await streamFetch(request, { headers: { Host: "evil.example", "X-Override": "two" } });
    expect(response.status).toBe(200);
    expect(lastHeaders["content-type"]).toBe("application/json");
    expect(lastHeaders["x-test"]).toBe("one");
    expect(lastHeaders["x-override"]).toBe("two");
    expect(lastHeaders.host).toContain("127.0.0.1");
    expect(lastBody).toBe('{"ok":true}');
  });
});
