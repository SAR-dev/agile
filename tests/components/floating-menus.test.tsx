// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { EditorLinkForm } from "@/components/wiki/editor/link-form";
import { EditorShell } from "@/components/wiki/editor-shell";
import en from "@/messages/en.json";

// jsdom has no layout engine; ProseMirror's coordsAtPos uses Range rects to
// position floating menus.
beforeAll(() => {
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
});

afterEach(() => cleanup());

function withIntl(children: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={{ editor: en.editor, common: en.common, ai: en.ai }}>
      {children}
    </NextIntlClientProvider>
  );
}

describe("floating editor menus", () => {
  it("opens the formatting bubble menu on a selection and toggles bold", async () => {
    let editor: Editor | null = null;
    render(
      withIntl(
        <EditorShell
          content="<p>Select me</p>"
          onReady={(ready) => {
            editor = ready;
          }}
        />,
      ),
    );
    await waitFor(() => expect(editor).not.toBeNull());
    expect(screen.queryByRole("toolbar")).toBeNull();

    editor!.commands.focus();
    editor!.commands.setTextSelection({ from: 1, to: 10 });
    const bold = await screen.findByRole("button", { name: en.editor.boldSelection });
    fireEvent.click(bold);
    expect(editor!.isActive("bold")).toBe(true);
    expect(editor!.getHTML()).toContain("<strong>Select me</strong>");
  });

  it("opens the + insert menu on an empty line and inserts a block", async () => {
    let editor: Editor | null = null;
    render(
      withIntl(
        <EditorShell
          content="<p>Intro</p><p></p>"
          onReady={(ready) => {
            editor = ready;
          }}
        />,
      ),
    );
    await waitFor(() => expect(editor).not.toBeNull());
    editor!.commands.focus();
    editor!.commands.setTextSelection(editor!.state.doc.content.size - 1);
    const insert = await screen.findByRole("button", { name: en.editor.insert });
    fireEvent.pointerDown(insert, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.editor.bulletList }));
    await waitFor(() => expect(editor!.getJSON().content?.map((node) => node.type)).toContain("bulletList"));
  });

  it("opens the overflow formatting menu with alignment and highlight colors", async () => {
    let editor: Editor | null = null;
    render(
      withIntl(
        <EditorShell
          content="<p>Select me</p>"
          onReady={(ready) => {
            editor = ready;
          }}
        />,
      ),
    );
    await waitFor(() => expect(editor).not.toBeNull());
    editor!.commands.focus();
    editor!.commands.setTextSelection({ from: 1, to: 10 });
    fireEvent.pointerDown(await screen.findByRole("button", { name: en.editor.moreFormatting }), { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.editor.alignCenter }));
    expect(editor!.getAttributes("paragraph").textAlign).toBe("center");
  });
});

describe("EditorLinkForm", () => {
  it("applies a safe href to the selection and closes", async () => {
    let editor: Editor | null = null;
    const onClose = vi.fn();
    render(
      withIntl(
        <EditorShell
          content="<p>Select me</p>"
          onReady={(ready) => {
            editor = ready;
          }}
        />,
      ),
    );
    await waitFor(() => expect(editor).not.toBeNull());
    editor!.commands.focus();
    editor!.commands.setTextSelection({ from: 1, to: 10 });
    render(withIntl(<EditorLinkForm editor={editor!} onClose={onClose} />));
    const input = await screen.findByRole("textbox", { name: en.editor.linkUrl });
    fireEvent.change(input, { target: { value: "javascript:alert(1)" } });
    expect(screen.getByRole("button", { name: en.editor.apply }).hasAttribute("disabled")).toBe(true);
    fireEvent.change(input, { target: { value: "https://example.test/guide" } });
    fireEvent.click(screen.getByRole("button", { name: en.editor.apply }));
    expect(editor!.getAttributes("link").href).toBe("https://example.test/guide");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
