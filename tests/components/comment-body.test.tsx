// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommentBody } from "@/components/issues/comment-body";

afterEach(() => cleanup());

const richDoc = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "bold", marks: [{ type: "bold" }] },
        { type: "text", text: " and " },
        { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://example.test" } }] },
        { type: "text", text: " and ", marks: [] },
        { type: "text", text: "bad", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] },
      ],
    },
    {
      type: "bulletList",
      content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "item one" }] }] }],
    },
    { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "imported heading" }] },
    {
      type: "image",
      attrs: { src: "/api/attachments/123e4567-e89b-12d3-a456-426614174000/download", alt: "shot" },
    },
  ],
};

describe("CommentBody", () => {
  it("renders marks, lists and links from the document", () => {
    render(<CommentBody doc={richDoc} text="fallback" />);
    expect(screen.getByText("bold").tagName).toBe("STRONG");
    expect(screen.getByRole("link", { name: "link" }).getAttribute("href")).toBe("https://example.test");
    expect(screen.getByText("item one")).toBeTruthy();
  });

  it("renders unsafe links as plain text, not anchors", () => {
    render(<CommentBody doc={richDoc} text="fallback" />);
    expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
    expect(screen.getByText("bad")).toBeTruthy();
  });

  it("degrades unknown node types to text instead of dropping them", () => {
    render(<CommentBody doc={richDoc} text="fallback" />);
    expect(screen.getByText("imported heading")).toBeTruthy();
  });

  it("reports inline image clicks and falls back to plain text without a document", () => {
    const onImageClick = vi.fn();
    const { rerender } = render(<CommentBody doc={richDoc} text="fallback" onImageClick={onImageClick} />);
    fireEvent.click(screen.getByRole("button", { name: "shot" }));
    expect(onImageClick).toHaveBeenCalledWith("/api/attachments/123e4567-e89b-12d3-a456-426614174000/download", "shot");

    rerender(<CommentBody doc={undefined} text="plain fallback" />);
    expect(screen.getByText("plain fallback")).toBeTruthy();
  });
});
