// @vitest-environment node
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { POST as mockChat } from "@/app/api/mock/ai/v1/chat/completions/route";

describe("mock AI chat endpoint", () => {
  it("returns a non-streaming completion with a finish_reason", async () => {
    const response = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "hello" }] }),
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.choices[0].finish_reason).toBe("stop");
    expect(typeof body.choices[0].message.content).toBe("string");
  });

  it("streams SSE chunks ending with a finish_reason and [DONE]", async () => {
    const response = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "hello" }], stream: true }),
      }),
    );
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).toContain('"finish_reason":"stop"');
    expect(text).toContain("data: [DONE]");
  });

  it("echoes the canned OK reply when asked", async () => {
    const response = await mockChat(
      new Request("http://localhost/api/mock/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: "please reply with ok" }], stream: true }),
      }),
    );
    const text = await response.text();
    expect(text).toContain("OK");
  });
});
