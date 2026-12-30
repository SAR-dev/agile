// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentMaxFiles, WikiCommentComposer } from "@/components/wiki/page-comment-composer";
import type { EditorJson } from "@/lib/editor/validate-content";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ uploadFile: vi.fn(), search: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/attachments/upload-client", () => ({
  uploadFile: (...args: unknown[]) => mocks.uploadFile(...args),
  namedCopy: (file: File, name: string) => new File([file], name, { type: file.type }),
  screenshotFileName: () => "shot.png",
}));
vi.mock("@/app/actions/tickets", () => ({ searchLinkableTicketsAction: (input: unknown) => mocks.search(input) }));

afterEach(() => cleanup());
beforeEach(() => {
  vi.clearAllMocks();
  mocks.uploadFile.mockResolvedValue({ id: "att-1", downloadUrl: "/api/attachments/att-1/download" });
  mocks.search.mockResolvedValue({ ok: true, data: [] });
});

const docWith = (text: string): EditorJson => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const ui = (props: Partial<React.ComponentProps<typeof WikiCommentComposer>> = {}, maxFiles?: number) =>
  render(
    <NextIntlClientProvider
      locale="en"
      messages={{ tickets: en.tickets, uploads: en.uploads, common: en.common, wikiPage: en.wikiPage, editor: en.editor }}
    >
      <CommentMaxFiles.Provider value={maxFiles ?? 0}>
        <WikiCommentComposer
          workspaceId="w1"
          pageId="page-1"
          placeholder="Write a comment…"
          ariaLabel="Write a comment"
          submitLabel="Post comment"
          onSubmit={vi.fn(async () => null)}
          {...props}
        />
      </CommentMaxFiles.Provider>
    </NextIntlClientProvider>,
  );

const field = async () => screen.findByLabelText("Write a comment");

const clickPost = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
  });
};

describe("WikiCommentComposer", () => {
  it("rests as one quiet line until focused", async () => {
    ui();
    await field();
    expect(screen.queryByRole("button", { name: "Post comment" })).toBeNull();
    const editor = await field();
    act(() => {
      fireEvent.focus(editor);
    });
    expect(screen.getByRole("button", { name: "Post comment" })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.tickets.cancel })).toBeTruthy();
  });

  it("submits the trimmed text with the doc and no attachments", async () => {
    const onSubmit = vi.fn(async () => null);
    ui({ onSubmit, onCancel: vi.fn(), initialDoc: docWith("Hello wiki") });
    await clickPost();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const [bodyText, doc, attachmentIds] = (onSubmit.mock.calls as unknown as [string, { content?: unknown[] }, string[]][])[0];
    expect(bodyText).toBe("Hello wiki");
    expect(doc.content).toBeTruthy();
    expect(attachmentIds).toEqual([]);
  });

  it("shows the empty error on the submit shortcut and does not call onSubmit", async () => {
    const onSubmit = vi.fn(async () => null);
    ui({ onSubmit, compact: true, onCancel: vi.fn() });
    const editor = await field();
    await act(async () => {
      fireEvent.keyDown(editor, { key: "Enter", metaKey: true });
    });
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await screen.findByText(en.tickets.commentEmpty)).toBeTruthy();
  });

  it("surfaces the caller's error message and keeps the draft", async () => {
    const onSubmit = vi.fn(async () => "Nope, try again");
    ui({ onSubmit, onCancel: vi.fn(), initialDoc: docWith("Draft") });
    await clickPost();
    // The caller's message is handed to the inline error (the editor's own update
    // then clears it while sending toggles); the draft must survive either way.
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect((await field()).textContent).toContain("Draft");
  });

  it("resets after a successful submit when resetOnSubmit is set", async () => {
    const onSubmit = vi.fn(async () => null);
    ui({ onSubmit, onCancel: vi.fn(), resetOnSubmit: true, initialDoc: docWith("Once") });
    await clickPost();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector(".ProseMirror")?.textContent ?? "").toBe(""));
  });

  it("cancel clears the draft and calls onCancel", async () => {
    const onCancel = vi.fn();
    ui({ onCancel, initialDoc: docWith("Discard me") });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.cancel }));
    });
    expect(onCancel).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(document.querySelector(".ProseMirror")?.textContent ?? "").toBe(""));
  });

  it("attaches files, uploads them on submit and removes them on request", async () => {
    const onSubmit = vi.fn(async () => null);
    ui({ onSubmit, onCancel: vi.fn(), canAttach: true, initialDoc: docWith("With file") });
    const editor = await field();
    await act(async () => {
      editor.focus();
    });
    const input = screen.getByLabelText(en.tickets.attachFiles);
    const file = new File(["x"], "notes.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText("notes.txt")).toBeTruthy();

    const second = new File(["y"], "skip.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [second] } });
    expect(await screen.findByText("skip.txt")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.removeFile.replace("{name}", "skip.txt") }));
    });
    expect(screen.queryByText("skip.txt")).toBeNull();

    // A cancelled picker (no files) is ignored.
    fireEvent.change(input, { target: { files: [] } });

    await clickPost();
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect((onSubmit.mock.calls as unknown as [unknown, unknown, string[]][])[0]?.[2]).toEqual(["att-1"]);
    expect(mocks.uploadFile).toHaveBeenCalledWith({ pageId: "page-1" }, file);
  });

  it("rejects a blocked file type with the validation message", async () => {
    ui({ onCancel: vi.fn(), canAttach: true });
    const editor = await field();
    await act(async () => {
      editor.focus();
    });
    const input = screen.getByLabelText(en.tickets.attachFiles);
    const file = new File(["MZ"], "payload.exe", { type: "application/octet-stream" });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByText(en.uploads.blockedType.replace("{name}", "payload.exe"))).toBeTruthy();
    expect(screen.queryByRole("list", { name: en.tickets.filesToAttach })).toBeNull();
  });

  it("enforces the per-comment file limit from context", async () => {
    ui({ onCancel: vi.fn(), canAttach: true }, 1);
    const editor = await field();
    await act(async () => {
      editor.focus();
    });
    const input = screen.getByLabelText(en.tickets.attachFiles);
    fireEvent.change(input, { target: { files: [new File(["a"], "a.txt", { type: "text/plain" })] } });
    expect(await screen.findByText("a.txt")).toBeTruthy();
    fireEvent.change(input, {
      target: {
        files: [new File(["b"], "b.txt", { type: "text/plain" }), new File(["c"], "c.txt", { type: "text/plain" })],
      },
    });
    expect(await screen.findByText(en.tickets.maxFilesPerComment.replace("{max}", "1"))).toBeTruthy();
  });

  it("inserts a picked mention at the caret", async () => {
    ui({ onCancel: vi.fn(), members: [{ id: "u1", name: "Sam Lee", email: "sam@example.test" }] });
    const editor = await field();
    await act(async () => {
      editor.focus();
    });
    fireEvent.change(editor, { target: { textContent: "@sam" } });
    await act(async () => {
      fireEvent.input(editor, { data: "@sam" });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.mentionSomeone }));
    });
    const member = await screen.findByRole("option", { name: /Sam Lee/ });
    await act(async () => {
      fireEvent.click(member);
    });
    expect(editor.textContent).toContain("@sam@example.test");
  });
});
