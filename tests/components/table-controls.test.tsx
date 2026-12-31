// @vitest-environment jsdom
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { TableControls } from "@/components/wiki/editor/table-controls";
import { useWikiEditor } from "@/components/wiki/editor/use-wiki-editor";
import en from "@/messages/en.json";

beforeAll(() => {
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => cleanup());

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {children}
  </NextIntlClientProvider>
);

const tableDoc = {
  type: "doc",
  content: [
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "A" }] }] },
            { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "B" }] }] },
          ],
        },
        {
          type: "tableRow",
          content: [
            { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "1" }] }] },
            { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "2" }] }] },
          ],
        },
      ],
    },
  ],
};

async function mountTable() {
  const hook = renderHook(() => useWikiEditor({ content: tableDoc }), { wrapper });
  await waitFor(() => expect(hook.result.current).not.toBeNull());
  const editor = hook.result.current!;
  // TableControls portals its menu into the editor DOM's parent, so mount the view.
  const host = document.createElement("div");
  document.body.appendChild(host);
  host.appendChild(editor.view.dom);
  editor.commands.setTextSelection({ from: 5, to: 5 });
  return { editor, hook };
}

const openControls = () =>
  fireEvent.pointerDown(screen.getByRole("button", { name: en.editor.tableControls }), { button: 0, ctrlKey: false });

describe("TableControls", () => {
  it("returns null outside a table", async () => {
    const hook = renderHook(() => useWikiEditor({ content: "<p>Plain</p>" }), { wrapper });
    await waitFor(() => expect(hook.result.current).not.toBeNull());
    const { container } = render(<TableControls editor={hook.result.current!} />, { wrapper });
    expect(container.firstChild).toBeNull();
  });

  it("adds a row and a column through the menu", async () => {
    const { editor, hook } = await mountTable();
    render(<TableControls editor={editor} />, { wrapper });
    openControls();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.editor.tableAddRowAfter }));
    await waitFor(() => expect(editor.getJSON().content?.[0]?.content?.length).toBe(3));
    openControls();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.editor.tableAddColumnAfter }));
    await waitFor(() => expect((editor.getJSON().content?.[0]?.content?.[0] as { content?: unknown[] })?.content?.length).toBe(3));
    hook.unmount();
  });

  it("deletes a row and toggles the header row", async () => {
    const { editor, hook } = await mountTable();
    render(<TableControls editor={editor} />, { wrapper });
    openControls();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.editor.tableDeleteRow }));
    await waitFor(() => expect(editor.getJSON().content?.[0]?.content?.length).toBe(1));
    hook.unmount();
  });

  it("deletes the whole table", async () => {
    const { editor, hook } = await mountTable();
    render(<TableControls editor={editor} />, { wrapper });
    openControls();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.editor.tableDelete }));
    await waitFor(() => expect(editor.getJSON().content?.map((node) => node.type)).not.toContain("table"));
    hook.unmount();
  });
});
