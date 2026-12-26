// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { postJson, requestJson } from "@/lib/client/api";

describe("requestJson", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the parsed ActionResult on success", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      json: async () => ({ ok: true, data: { id: "1" } }),
    });
    const result = await requestJson<{ id: string }>("/api/x", "GET");
    expect(result).toEqual({ ok: true, data: { id: "1" } });
  });

  it("sends a JSON body for POST", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      json: async () => ({ ok: true, data: null }),
    });
    await requestJson("/api/x", "POST", { a: 1 });
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/x", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: 1 }),
    });
  });

  it("omits the body for GET", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      json: async () => ({ ok: true, data: null }),
    });
    await requestJson("/api/x", "GET");
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/x", { method: "GET", headers: undefined, body: undefined });
  });

  it("falls back to a network error when the response is not an ActionResult", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      json: async () => ({ foo: "bar" }),
    });
    const result = await requestJson("/api/x", "GET");
    expect(result).toEqual({ ok: false, error: { code: "network", message: "Request could not be completed" } });
  });

  it("falls back to a network error when fetch rejects", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error("boom"));
    const result = await requestJson("/api/x", "DELETE");
    expect(result).toEqual({ ok: false, error: { code: "network", message: "Request could not be completed" } });
  });

  it("falls back when json() rejects", async () => {
    (globalThis.fetch as ReturnType<typeof vi.fn>).mockResolvedValue({
      json: async () => {
        throw new Error("bad json");
      },
    });
    const result = await requestJson("/api/x", "GET");
    expect(result).toEqual({ ok: false, error: { code: "network", message: "Request could not be completed" } });
  });
});

describe("postJson", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ json: async () => ({ ok: true, data: 42 }) }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("delegates to requestJson with POST", async () => {
    const result = await postJson("/api/x", { a: 1 });
    expect(result).toEqual({ ok: true, data: 42 });
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/x", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ a: 1 }),
    });
  });
});
