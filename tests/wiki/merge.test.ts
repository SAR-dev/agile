import { describe, expect, it } from "vitest";
import type { EditorJson } from "@/lib/editor/validate-content";
import { mergeWikiDocs } from "@/lib/wiki/merge";

const p = (text: string): EditorJson => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (...texts: string[]): EditorJson => ({ type: "doc", content: texts.map(p) });
const texts = (value: EditorJson): string[] =>
  (value.content ?? []).flatMap((block) =>
    block.type === "paragraph"
      ? [(block.content ?? []).map((child) => child.text ?? "").join("")]
      : block.type === "panel"
        ? (block.content ?? []).map((child) => (child.content ?? []).map((grand) => grand.text ?? "").join(""))
        : [],
  );

describe("mergeWikiDocs", () => {
  it("fast-forwards when only the incoming side changed", () => {
    const result = mergeWikiDocs(doc("a", "b"), doc("a", "b"), doc("a2", "b"));
    expect(result).toEqual({ doc: doc("a2", "b"), conflictBlocks: 0 });
  });

  it("keeps current when only the current side changed", () => {
    const result = mergeWikiDocs(doc("a", "b"), doc("a2", "b"), doc("a", "b"));
    expect(result.doc).toEqual(doc("a2", "b"));
    expect(result.conflictBlocks).toBe(0);
  });

  it("merges non-overlapping edits from both sides", () => {
    const result = mergeWikiDocs(doc("a", "b", "c"), doc("a current", "b", "c"), doc("a", "b", "c yours"));
    expect(texts(result.doc)).toEqual(["a current", "b", "c yours"]);
    expect(result.conflictBlocks).toBe(0);
  });

  it("dedupes identical changes made on both sides", () => {
    const result = mergeWikiDocs(doc("a"), doc("a2"), doc("a2"));
    expect(result.doc).toEqual(doc("a2"));
    expect(result.conflictBlocks).toBe(0);
  });

  it("wraps same-block divergent edits in a single conflict panel holding both", () => {
    const result = mergeWikiDocs(doc("a", "b"), doc("a current", "b"), doc("a yours", "b"));
    expect(result.conflictBlocks).toBe(1);
    expect(result.doc.content?.[0]?.type).toBe("panel");
    expect(JSON.stringify(result.doc)).toContain("a current");
    expect(JSON.stringify(result.doc)).toContain("a yours");
    expect(texts(result.doc)).toEqual(["a current", "a yours", "b"]);
  });

  it("keeps insertions from both sides at the same anchor", () => {
    const result = mergeWikiDocs(doc("a", "z"), doc("a", "from current", "z"), doc("a", "from yours", "z"));
    expect(texts(result.doc)).toEqual(["a", "from current", "from yours", "z"]);
    expect(result.conflictBlocks).toBe(0);
  });

  it("treats delete-versus-edit as a conflict (deletion only wins when unopposed)", () => {
    const deleted = mergeWikiDocs(doc("a", "b"), doc("a"), doc("a", "b"));
    expect(texts(deleted.doc)).toEqual(["a"]);
    const conflicted = mergeWikiDocs(doc("a", "b"), doc("a"), doc("a", "b edited"));
    expect(conflicted.conflictBlocks).toBe(1);
    expect(JSON.stringify(conflicted.doc)).toContain("b edited");
  });
});
