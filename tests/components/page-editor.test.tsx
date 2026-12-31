// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import en from "@/messages/en.json";

beforeAll(() => {
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof PageEditor>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <PageEditor content="<p>Body text</p>" {...props} />
    </NextIntlClientProvider>,
  );

const editor = () => screen.getByRole("textbox", { name: en.editor.contentAria });

describe("PageEditor", () => {
  it("renders the title slot, body and full-width toggle", async () => {
    ui({ children: <h1>Page title</h1>, toolbarRight: <button type="button">Publish</button> });
    expect(screen.getByText("Page title")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Publish" })).toBeTruthy();
    expect(editor()).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.editor.fullWidth }));
    expect(screen.getByRole("button", { name: en.editor.fullWidth }).getAttribute("aria-pressed")).toBe("true");
  });

  it("wires AI assist to the current text", async () => {
    const onAiAssist = vi.fn();
    ui({ onAiAssist, aiLabel: "Draft with AI" });
    fireEvent.click(screen.getByRole("button", { name: "Draft with AI" }));
    expect(onAiAssist).toHaveBeenCalledWith(expect.stringContaining("Body text"));
  });

  it("exposes the floating insert menu on an empty line", async () => {
    ui({ content: "<p>Intro</p><p></p>", onUploadImage: vi.fn(async () => null) });
    const field = editor();
    await waitFor(() => expect(field.textContent).toContain("Intro"));
    await act(async () => {
      field.focus();
    });
    const insert = await screen.findByRole("button", { name: en.editor.insert });
    fireEvent.click(insert);
    expect(await screen.findByRole("option", { name: en.editor.heading1 })).toBeTruthy();
  });

  it("shows the selection bubble menu when text is selected", async () => {
    const onReady = vi.fn();
    ui({ onReady });
    await waitFor(() => expect(onReady).toHaveBeenCalledTimes(1));
    const instance = onReady.mock.calls[0]?.[0] as {
      commands: { focus: () => void; setTextSelection: (range: { from: number; to: number }) => void };
      isDestroyed?: boolean;
    };
    await act(async () => {
      instance.commands.focus();
      instance.commands.setTextSelection({ from: 1, to: 9 });
    });
    expect(await screen.findByRole("button", { name: en.editor.bold })).toBeTruthy();
  });

  it("resolves page links in one batch after mount", async () => {
    const pageId = "00000000-0000-4000-a000-000000000001";
    const onResolvePages = vi.fn(async () => [{ pageId, state: "ok" as const, title: "Linked page", spaceKey: "DOCS", archived: false }]);
    ui({
      content: `<p><a data-page-link data-page-id="${pageId}">Linked page</a></p>`,
      onResolvePages,
      initialPageLinks: {},
    });
    await waitFor(() => expect(onResolvePages).toHaveBeenCalledWith([pageId]), { timeout: 3000 });
  });
});
