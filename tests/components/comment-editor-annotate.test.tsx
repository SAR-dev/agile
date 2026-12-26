// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentEditor } from "@/components/tickets/comment-editor";
import en from "@/messages/en.json";

// The real menu only mounts once it can be positioned, which jsdom cannot do.
vi.mock("@tiptap/react/menus", () => ({ BubbleMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/app/actions/attachments", () => ({ deleteAttachmentAction: vi.fn() }));

const ORIGINAL = "11111111-1111-4111-8111-111111111111";
const SRC = `/api/attachments/${ORIGINAL}/download`;
const COPY = "/api/attachments/22222222-2222-4222-8222-222222222222/download";

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Blob(["png"]))),
  );
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width: 100, height: 100 })),
  );
  const context = new Proxy({}, { get: () => () => undefined, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["png"])));
  vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 100));
  HTMLCanvasElement.prototype.setPointerCapture = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function setup(props: Partial<React.ComponentProps<typeof CommentEditor>>) {
  let editor: Editor | null = null;
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, editor: en.editor }}>
      <CommentEditor
        initialDoc={{ type: "doc", content: [{ type: "image", attrs: { src: SRC } }, { type: "paragraph" }] }}
        placeholder="Write a comment…"
        ariaLabel="Comment editor"
        onDocChange={vi.fn()}
        onSubmitShortcut={vi.fn()}
        onReady={(ready) => {
          editor = ready;
        }}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  await waitFor(() => expect(editor).not.toBeNull());
  const ready = editor as unknown as Editor;
  ready.commands.setNodeSelection(0);
  return ready;
}

/** Events are built by hand: jsdom has no PointerEvent, so fireEvent drops the coordinates. */
function drag(canvas: Element) {
  const at = (type: string, x: number) => new MouseEvent(type, { bubbles: true, clientX: x, clientY: x });
  fireEvent(canvas, at("pointerdown", 10));
  fireEvent(canvas, at("pointerup", 60));
}

async function annotate(tool: keyof typeof en.editor.annotateTools) {
  fireEvent.click(await screen.findByRole("button", { name: en.editor.annotate }));
  fireEvent.click(screen.getByRole("button", { name: en.editor.annotateTools[tool] }));
  const canvas = screen.getByLabelText(en.editor.annotate, { selector: "canvas" });
  await waitFor(() => expect(canvas.getAttribute("width")).toBe("100"));
  drag(canvas);
  const save = screen.getByRole("button", { name: en.editor.annotateSave });
  await waitFor(() => expect(save.hasAttribute("disabled")).toBe(false));
  fireEvent.click(save);
}

describe("annotating an image in a comment", () => {
  it("uploads the annotated copy and swaps it into the comment", async () => {
    const upload = vi.fn(async () => COPY);
    const redacted = vi.fn();
    const editor = await setup({ onUploadImage: upload, onImageRedacted: redacted });
    await annotate("box");
    await waitFor(() => expect(editor.getJSON().content?.[0]?.attrs?.src).toBe(COPY));
    expect(upload).toHaveBeenCalledOnce();
    expect(redacted).not.toHaveBeenCalled();
  });

  it("reports the original after a blur", async () => {
    const redacted = vi.fn();
    await setup({ onUploadImage: async () => COPY, onImageRedacted: redacted });
    await annotate("blur");
    await waitFor(() => expect(redacted).toHaveBeenCalledWith(ORIGINAL));
  });

  it("is not offered where images cannot be uploaded", async () => {
    await setup({});
    expect(screen.queryByRole("button", { name: en.editor.annotate })).toBeNull();
  });
});
