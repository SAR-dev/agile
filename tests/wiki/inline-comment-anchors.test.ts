// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { type AnchorComment, resolveAnchors, textNodeOffsets, unwrapAnchors, wrapAnchors } from "@/components/wiki/inline-comment-anchors";

function root(html: string): HTMLElement {
  const element = document.createElement("div");
  element.innerHTML = html;
  return element;
}

const comment = (id: string, from: number, to: number, quote: string, resolved = false): AnchorComment => ({
  id,
  anchor: { from, to, quote },
  resolved,
});

describe("textNodeOffsets", () => {
  it("counts offsets across nested elements", () => {
    const nodes = textNodeOffsets(root("<p>Hello <strong>world</strong>!</p>"));
    expect(nodes.map((entry) => entry.start)).toEqual([0, 6, 11]);
    expect(nodes.map((entry) => entry.node.nodeValue)).toEqual(["Hello ", "world", "!"]);
  });
});

describe("resolveAnchors", () => {
  it("keeps exact offsets when the quote still matches", () => {
    expect(resolveAnchors(root("<p>Hello world again</p>"), [comment("c1", 6, 11, "world")])).toEqual([
      { id: "c1", from: 6, to: 11, resolved: false },
    ]);
  });

  it("falls back to the quote's first occurrence after an edit shifted it", () => {
    expect(resolveAnchors(root("<p>Hello world again</p>"), [comment("c1", 0, 5, "world")])).toEqual([
      { id: "c1", from: 6, to: 11, resolved: false },
    ]);
  });

  it("drops an anchor whose quote no longer exists", () => {
    expect(resolveAnchors(root("<p>Hello</p>"), [comment("c1", 0, 5, "gone")])).toEqual([]);
  });
});

describe("wrapAnchors / unwrapAnchors", () => {
  it("wraps a range that spans elements and restores the text", () => {
    const element = root("<p>Hello <strong>world</strong> again</p>");
    const original = element.textContent;
    wrapAnchors(element, resolveAnchors(element, [comment("c1", 3, 8, "lo wo")]));
    const marks = [...element.querySelectorAll("mark[data-comment-anchor]")];
    expect(marks.map((mark) => mark.textContent).join("")).toBe("lo wo");
    expect(marks.every((mark) => mark.getAttribute("data-comment-anchor") === "c1")).toBe(true);
    unwrapAnchors(element);
    expect(element.textContent).toBe(original);
    expect(element.querySelectorAll("mark").length).toBe(0);
  });

  it("splits overlapping ranges into shared segments", () => {
    const element = root("<p>abcdef</p>");
    wrapAnchors(element, [
      { id: "a", from: 0, to: 4, resolved: false },
      { id: "b", from: 2, to: 6, resolved: false },
    ]);
    expect([...element.querySelectorAll("mark")].map((mark) => [mark.textContent, mark.getAttribute("data-comment-anchor")])).toEqual([
      ["ab", "a"],
      ["cd", "a b"],
      ["ef", "b"],
    ]);
  });

  it("marks a resolved thread so it can render muted", () => {
    const element = root("<p>abcdef</p>");
    wrapAnchors(element, [{ id: "a", from: 0, to: 2, resolved: true }]);
    expect(element.querySelector("mark")?.getAttribute("data-comment-resolved")).toBe("true");
  });
});
