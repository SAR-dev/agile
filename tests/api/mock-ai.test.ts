// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST as mockChat } from "@/app/api/mock/ai/v1/chat/completions/route";

function parseSseEvents(raw: string): string[] {
  expect(raw).not.toContain("\\n\\n");
  return raw
    .split("\n\n")
    .map((block) => block.trim())
    .filter((block) => block.startsWith("data:"))
    .map((block) => block.slice(5).trim());
}

afterEach(() => {
  vi.doUnmock("@/lib/env");
  vi.resetModules();
});

describe("mock AI chat endpoint", () => {
  it("returns a non-streaming completion with index and finish_reason", async () => {
    const response = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "hello" }] }),
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.choices[0].index).toBe(0);
    expect(body.choices[0].finish_reason).toBe("stop");
    expect(body.choices[0].message.content).toBe("Mock draft for: hello");
  });

  it("echoes the question, not the project data sent ahead of it", async () => {
    const content = "<project_data>\nreply with ok [slow]\n</project_data>\n\nQuestion:\nWhat is blocked?";
    const response = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content }] }),
      }),
    );
    expect((await response.json()).choices[0].message.content).toBe("Mock draft for: What is blocked?");
  });

  it("echoes the question, not the app docs sent behind the project data", async () => {
    const content =
      "<project_data>\nsecret ticket titles\n</project_data>\n\n<app_docs>\nHow to add a status: owners only.\n</app_docs>\n\nQuestion:\nWhat is blocked?";
    const response = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content }] }),
      }),
    );
    expect((await response.json()).choices[0].message.content).toBe("Mock draft for: What is blocked?");
  });

  it("streams valid SSE events ending with finish_reason and [DONE]", async () => {
    const response = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "こんにちは" }], stream: true }),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    expect(response.headers.get("cache-control")).toContain("no-transform");
    const events = parseSseEvents(await response.text());
    expect(events).toHaveLength(3);
    const first = JSON.parse(events[0] ?? "{}");
    const second = JSON.parse(events[1] ?? "{}");
    expect(first.object).toBe("chat.completion.chunk");
    expect(first.choices[0].index).toBe(0);
    expect(first.choices[0].delta).toEqual({ role: "assistant", content: "Mock draft for: こんにちは" });
    expect(first.choices[0].finish_reason).toBeNull();
    expect(second.choices[0].finish_reason).toBe("stop");
    expect(events[2]).toBe("[DONE]");
  });

  it("echoes the canned OK reply when asked", async () => {
    const response = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "please reply with ok" }], stream: true }),
      }),
    );
    const events = parseSseEvents(await response.text());
    const first = JSON.parse(events[0] ?? "{}");
    expect(first.choices[0].delta.content).toBe("OK");
  });

  it("supports multipart content arrays and malformed messages safely", async () => {
    const multipart = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: [{ type: "text", text: "from parts" }] }],
        }),
      }),
    );
    expect(multipart.status).toBe(200);
    expect((await multipart.json()).choices[0].message.content).toBe("Mock draft for: from parts");

    const invalid = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: "not-an-array" }),
      }),
    );
    expect(invalid.status).toBe(200);
    expect((await invalid.json()).choices[0].message.content).toBe("Mock draft for: ");
  });

  it("returns 404 in production when ALLOW_MOCK_API is disabled", async () => {
    vi.resetModules();
    vi.doMock("@/lib/env", () => ({ env: { NODE_ENV: "production", ALLOW_MOCK_API: false } }));
    const { POST: prodMockChat } = await import("@/app/api/mock/ai/v1/chat/completions/route");
    const response = await prodMockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }),
      }),
    );
    expect(response.status).toBe(404);
  });
});
