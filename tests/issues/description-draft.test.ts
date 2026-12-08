import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearDescriptionDraft, readDescriptionDraft, saveDescriptionDraft } from "@/lib/issues/description";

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
    saveDescriptionDraft("issue-1", DOC, "2026-12-01T10:00:00.000Z");
    expect(readDescriptionDraft("issue-1")).toEqual({ baseUpdatedAt: "2026-12-01T10:00:00.000Z", doc: DOC });
  });

  it("reads a draft saved before versions existed as having an unknown base", () => {
    store.set("agile:issue-desc:issue-2", JSON.stringify(DOC));
    expect(readDescriptionDraft("issue-2")).toEqual({ baseUpdatedAt: null, doc: DOC });
  });

  it("ignores junk and clears on request", () => {
    store.set("agile:issue-desc:issue-3", "not json");
    expect(readDescriptionDraft("issue-3")).toBeNull();
    store.set("agile:issue-desc:issue-3", JSON.stringify({ hello: "world" }));
    expect(readDescriptionDraft("issue-3")).toBeNull();

    saveDescriptionDraft("issue-4", DOC, "2026-12-01T10:00:00.000Z");
    clearDescriptionDraft("issue-4");
    expect(readDescriptionDraft("issue-4")).toBeNull();
  });
});
