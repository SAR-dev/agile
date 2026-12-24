import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDescriptionDraft, readDescriptionDraft, saveDescriptionDraft } from "@/lib/tickets/description";

const DOC = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "my draft" }] }] };

function stubStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  return store;
}

describe("description drafts remember the version they started from", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = stubStorage();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("round-trips the document with its base version", () => {
    saveDescriptionDraft("ticket-1", DOC, "2026-12-01T10:00:00.000Z");
    expect(readDescriptionDraft("ticket-1")).toEqual({ baseUpdatedAt: "2026-12-01T10:00:00.000Z", doc: DOC });
  });

  it("reads a draft saved before versions existed as having an unknown base", () => {
    store.set("agile:ticket-desc:ticket-2", JSON.stringify(DOC));
    expect(readDescriptionDraft("ticket-2")).toEqual({ baseUpdatedAt: null, doc: DOC });
  });

  it("ignores junk and clears on request", () => {
    store.set("agile:ticket-desc:ticket-3", "not json");
    expect(readDescriptionDraft("ticket-3")).toBeNull();
    store.set("agile:ticket-desc:ticket-3", JSON.stringify({ hello: "world" }));
    expect(readDescriptionDraft("ticket-3")).toBeNull();

    saveDescriptionDraft("ticket-4", DOC, "2026-12-01T10:00:00.000Z");
    clearDescriptionDraft("ticket-4");
    expect(readDescriptionDraft("ticket-4")).toBeNull();
  });
});
