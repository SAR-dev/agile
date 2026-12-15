import { describe, expect, it } from "vitest";
import {
  checkCommentJson,
  commentDocFromText,
  hasCommentContent,
  inlineImageAttachmentIds,
  plainTextFromCommentJson,
} from "@/lib/comments/rich-text";

const doc = (content: unknown[]) => ({ type: "doc", content });
const para = (text: string, marks?: unknown[]) => ({ type: "paragraph", content: [{ type: "text", text, ...(marks ? { marks } : {}) }] });

describe("checkCommentJson", () => {
  it("accepts the comment subset", () => {
    const value = doc([
      para("hello", [{ type: "bold" }, { type: "link", attrs: { href: "https://example.test" } }]),
      { type: "bulletList", content: [{ type: "listItem", content: [para("one")] }] },
      { type: "codeBlock", content: [{ type: "text", text: "x++" }] },
      { type: "image", attrs: { src: "/api/attachments/123e4567-e89b-12d3-a456-426614174000/download" } },
    ]);
    expect(checkCommentJson(value)).toBeNull();
  });

  it("rejects nodes and marks outside the subset", () => {
    expect(checkCommentJson(doc([{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "h" }] }]))).toBeTruthy();
    expect(checkCommentJson(doc([para("u", [{ type: "underline" }])]))).toBeTruthy();
    expect(checkCommentJson(doc([{ type: "table", content: [] }]))).toBeTruthy();
    expect(checkCommentJson(doc([{ type: "taskList", content: [] }]))).toBeTruthy();
  });

  it("rejects unsafe links and foreign image sources (shared validator)", () => {
    expect(checkCommentJson(doc([para("x", [{ type: "link", attrs: { href: "javascript:alert(1)" } }])]))).toBeTruthy();
    expect(checkCommentJson(doc([{ type: "image", attrs: { src: "https://evil.test/x.png" } }]))).toBeTruthy();
    expect(checkCommentJson("nope")).toBeTruthy();
    expect(checkCommentJson({ type: "paragraph" })).toBeTruthy();
  });
});

describe("plainTextFromCommentJson", () => {
  it("derives block-separated text and url-free image placeholders", () => {
    const value = doc([
      para("first", [{ type: "bold" }]),
      {
        type: "bulletList",
        content: [
          { type: "listItem", content: [para("one")] },
          { type: "listItem", content: [para("two")] },
        ],
      },
      { type: "image", attrs: { src: "/api/attachments/123e4567-e89b-12d3-a456-426614174000/download" } },
      { type: "codeBlock", content: [{ type: "text", text: "code" }] },
    ]);
    expect(plainTextFromCommentJson(value)).toBe("first\n\none\n\ntwo\n\ncode");
  });

  it("still extracts text from unknown node types (imports)", () => {
    const value = doc([{ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [para("cell")] }] }] }]);
    expect(plainTextFromCommentJson(value)).toContain("cell");
  });
});

describe("hasCommentContent / inlineImageAttachmentIds / commentDocFromText", () => {
  it("detects content and image-only comments", () => {
    expect(hasCommentContent(doc([para("hi")]))).toBe(true);
    expect(hasCommentContent(doc([{ type: "paragraph" }]))).toBe(false);
    expect(
      hasCommentContent(doc([{ type: "image", attrs: { src: "/api/attachments/123e4567-e89b-12d3-a456-426614174000/download" } }])),
    ).toBe(true);
    expect(hasCommentContent(null)).toBe(false);
  });

  it("extracts attachment ids from image nodes only", () => {
    const value = doc([
      para("x"),
      { type: "image", attrs: { src: "/api/attachments/123e4567-e89b-12d3-a456-426614174000/download" } },
      { type: "image", attrs: { src: "https://evil.test/x.png" } },
    ]);
    expect([...inlineImageAttachmentIds(value)]).toEqual(["123e4567-e89b-12d3-a456-426614174000"]);
  });

  it("round-trips legacy plain text into a minimal doc", () => {
    const derived = commentDocFromText("line one\nline two\n\nsecond para");
    expect(checkCommentJson(derived)).toBeNull();
    expect(plainTextFromCommentJson(derived)).toBe("line one\nline two\n\nsecond para");
    expect(hasCommentContent(commentDocFromText(""))).toBe(false);
  });
});
