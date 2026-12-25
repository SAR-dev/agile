// @vitest-environment node
import { createServer, type Server } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { streamFetch } from "@/lib/ai/stream-fetch";

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/json") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: "hello from json" } }] }));
      return;
    }
    if (req.url === "/sse") {
      res.setHeader("Content-Type", "text/event-stream");
      res.write('data: {"choices":[{"delta":{"content":"hi"},"finish_reason":null}]}\n\n');
      res.write('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n');
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }
    if (req.url === "/redirect") {
      res.statusCode = 302;
      res.setHeader("Location", `${baseUrl}/json`);
      res.end();
      return;
    }
    if (req.url === "/status/401") {
      res.statusCode = 401;
      res.end(JSON.stringify({ error: { message: "bad key" } }));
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
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  baseUrl = `http://127.0.0.1:${port}`;
});

afterEach(() => {
  // nothing to clean; server is shared
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("streamFetch", () => {
  it("turns a plain JSON reply into an SSE stream with a finish_reason", async () => {
    const response = await streamFetch(`${baseUrl}/json`, { method: "POST", body: "{}" });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('"finish_reason":null');
    expect(text).toContain('"content":"hello from json"');
    expect(text).toContain('"finish_reason":"stop"');
    expect(text).toContain("data: [DONE]");
  });

  it("passes an SSE stream through", async () => {
    const response = await streamFetch(`${baseUrl}/sse`, { method: "POST", body: "{}" });
    const text = await response.text();
    expect(text).toContain('"content":"hi"');
    expect(text).toContain('"finish_reason":"stop"');
  });

  it("never follows redirects", async () => {
    await expect(streamFetch(`${baseUrl}/redirect`, { method: "POST", body: "{}" })).rejects.toThrow(/redirected/i);
  });

  it("maps non-2xx statuses to typed errors", async () => {
    await expect(streamFetch(`${baseUrl}/status/401`, { method: "POST", body: "{}" })).rejects.toThrow(/rejectedCredentials|credentials/i);
  });

  it("enforces the response size limit", async () => {
    try {
      await streamFetch(`${baseUrl}/oversized`, { method: "POST", body: "{}" });
      throw new Error("expected throw");
    } catch (error) {
      expect((error as { key?: string }).key).toBe("ai.badResponse");
    }
  });

  it("honours an already-aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(streamFetch(`${baseUrl}/json`, { method: "POST", body: "{}", signal: controller.signal })).rejects.toThrow();
  });
});
