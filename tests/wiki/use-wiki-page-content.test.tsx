// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { useWikiPageContent } from "@/components/wiki/use-wiki-page-content";
import en from "@/messages/en.json";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.getSelection()?.removeAllRanges();
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {children}
  </NextIntlClientProvider>
);

describe("useWikiPageContent", () => {
  it("sanitizes initial HTML and wires selection listeners", () => {
    const html = "<h1 id='a'>Alpha</h1><p>Hello</p><script>alert(1)</script>";
    const { result } = renderHook(() => useWikiPageContent(undefined, html), { wrapper });
    expect(result.current.html).toContain("Alpha");
    expect(result.current.html).not.toContain("<script");

    const root = document.createElement("div");
    root.innerHTML = result.current.html;
    document.body.appendChild(root);
    act(() => {
      result.current.contentRefCallback(root);
      root.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    });
    expect(result.current.anchor).toBeNull();
  });

  it("clears a selection anchor on scroll and supports manual anchor state", () => {
    const { result } = renderHook(() => useWikiPageContent(undefined, "<p>Hello world</p>"), { wrapper });
    act(() => result.current.setAnchor({ from: 0, to: 5, quote: "Hello", top: 10, left: 20 }));
    act(() => result.current.setAnchorOpen(true));
    act(() => result.current.setAnchorDraft("A note"));
    expect(result.current.anchor?.quote).toBe("Hello");
    expect(result.current.anchorOpen).toBe(true);
    expect(result.current.anchorDraft).toBe("A note");

    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(result.current.anchor).toBeNull();
  });
});
