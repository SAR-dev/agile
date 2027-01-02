// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentComposer } from "@/components/tickets/comment-composer";
import type { CommentData } from "@/lib/comments/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  link: vi.fn(),
  uploadTicketFile: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/comments", () => ({ createCommentAction: (input: unknown) => mocks.create(input) }));
vi.mock("@/app/actions/attachments", () => ({ linkCommentAttachmentsAction: (input: unknown) => mocks.link(input) }));
vi.mock("@/lib/attachments/upload-client", () => ({
  uploadTicketFile: (...args: unknown[]) => mocks.uploadTicketFile(...args),
  namedCopy: (file: File, name: string) => new File([file], name, { type: file.type }),
  screenshotFileName: () => "shot.png",
  uploadFile: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

const created = (overrides: Partial<CommentData> = {}): CommentData => ({
  id: "c9",
  author: { id: "u1", name: "Ana" },
  body: "Hello there",
  createdAt: "2026-01-02T00:00:00Z",
  editedAt: null,
  deletedAt: null,
  pinnedAt: null,
  pinnedBy: null,
  resolvedAt: null,
  resolvedBy: null,
  reactions: [],
  replies: [],
  replyCount: 0,
  attachments: [],
  ...overrides,
});

const ui = (props: Partial<React.ComponentProps<typeof CommentComposer>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, uploads: en.uploads, common: en.common, editor: en.editor }}>
      <CommentComposer {...props} />
    </NextIntlClientProvider>,
  );

beforeAll(() => {
  // jsdom has no layout; ProseMirror needs Range rects when it applies DOM changes.
  const rect = () => ({ x: 10, y: 10, top: 10, left: 10, bottom: 20, right: 100, width: 90, height: 10, toJSON: () => ({}) });
  Range.prototype.getClientRects = () => [rect()] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = rect as unknown as () => DOMRect;
});

/**
 * jsdom has no user-event and no execCommand; drive ProseMirror through its
 * composition path (start, mutate the DOM like a browser would, end), which
 * is the route IME input takes into the document.
 */
async function typeInto(text: string) {
  const el = await screen.findByLabelText(en.tickets.writeCommentAria);
  const pm = (el.querySelector(".ProseMirror") ?? el) as HTMLElement;
  await act(async () => {
    pm.focus();
  });
  const paragraph = pm.querySelector("p") as HTMLElement;
  await act(async () => {
    pm.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "" }));
    paragraph.appendChild(document.createTextNode(text));
    pm.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: text }));
    await new Promise((resolve) => setTimeout(resolve, 10));
  });
  return el;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockResolvedValue({ ok: true, data: created() });
  mocks.link.mockResolvedValue({ ok: true, data: created({ attachments: [{ id: "a1" } as never] }) });
  mocks.uploadTicketFile.mockResolvedValue({ id: "a1", downloadUrl: "/api/attachments/a1/download" });
});

afterEach(() => cleanup());

describe("CommentComposer submit", () => {
  it("showcase mode: hands the trimmed body to onSubmit and clears", async () => {
    const onSubmit = vi.fn();
    ui({ onSubmit, compact: true, onCancel: vi.fn() });
    await typeInto("Hello there");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.comment }));
    });
    expect(onSubmit).toHaveBeenCalledWith("Hello there");
  });

  it("posts through the server action and reports success", async () => {
    const onSuccess = vi.fn();
    ui({ workspaceId: "w1", ticketKey: "ENG-1", ticketId: "t1", onSuccess });
    await typeInto("Hello there");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.comment }));
    });
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    const input = mocks.create.mock.calls[0]?.[0] as { workspaceId: string; key: string; body: string };
    expect(input.workspaceId).toBe("w1");
    expect(input.key).toBe("ENG-1");
    expect(input.body).toBe("Hello there");
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(onSuccess.mock.calls[0]?.[0]).toMatchObject({ id: "c9" });
  });

  it("shows the server error and keeps the draft when posting fails", async () => {
    mocks.create.mockResolvedValueOnce({ ok: false, error: { message: "Nope" } });
    ui({ workspaceId: "w1", ticketKey: "ENG-1", ticketId: "t1" });
    const editor = await typeInto("Keep me");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.comment }));
    });
    expect(await screen.findByText("Nope")).toBeTruthy();
    expect(editor.textContent).toContain("Keep me");
  });

  it("uploads attached files first, then links them to the new comment", async () => {
    const onSuccess = vi.fn();
    const onCreated = vi.fn();
    ui({ workspaceId: "w1", ticketKey: "ENG-1", ticketId: "t1", onSuccess, onCreated });
    await typeInto("With file");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["x"], "notes.txt", { type: "text/plain" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    expect(await screen.findByText("notes.txt")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.comment }));
    });
    await waitFor(() => expect(mocks.uploadTicketFile).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mocks.link).toHaveBeenCalledWith({ commentId: "c9", attachmentIds: ["a1"] }));
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("enforces the per-comment file cap before uploading", async () => {
    ui({ workspaceId: "w1", ticketKey: "ENG-1", ticketId: "t1", maxFiles: 1 });
    await typeInto("Cap");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, {
        target: { files: [new File(["a"], "a.txt", { type: "text/plain" }), new File(["b"], "b.txt", { type: "text/plain" })] },
      });
    });
    expect(mocks.toastError).toHaveBeenCalledWith(en.tickets.maxFilesPerComment.replace("{max}", "1"));
    expect(screen.queryByText("a.txt")).toBeNull();
  });

  it("rejects a blocked file type with a toast", async () => {
    ui({ workspaceId: "w1", ticketKey: "ENG-1", ticketId: "t1" });
    await typeInto("Cap");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["x"], "x.exe", { type: "application/octet-stream" })] } });
    });
    expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining("x.exe"));
    expect(screen.queryByText("x.exe")).toBeNull();
  });

  it("removes a pending file before submitting", async () => {
    ui({ workspaceId: "w1", ticketKey: "ENG-1", ticketId: "t1" });
    await typeInto("Text");
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["x"], "gone.txt", { type: "text/plain" })] } });
    });
    expect(await screen.findByText("gone.txt")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.removeFile.replace("{name}", "gone.txt") }));
    });
    expect(screen.queryByText("gone.txt")).toBeNull();
  });
});
