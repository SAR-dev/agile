// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentItem } from "@/components/tickets/comment-item";
import type { CommentData } from "@/lib/comments/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
  react: vi.fn(),
  addToTodo: vi.fn(),
  applyNode: vi.fn(),
  markDeleted: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/app/actions/comments", () => ({
  updateCommentAction: (input: unknown) => mocks.update(input),
  deleteCommentAction: (input: unknown) => mocks.remove(input),
  toggleReactionAction: (input: unknown) => mocks.react(input),
}));
vi.mock("@/app/actions/attachments", () => ({
  linkCommentAttachmentsAction: vi.fn(async () => ({ ok: true, data: { attachments: [] } })),
}));
vi.mock("@/components/todos/use-add-to-todo", () => ({ useAddToTodo: () => ({ addToTodo: mocks.addToTodo, adding: false }) }));
vi.mock("@/components/day-plan/use-day-plan-source", () => ({
  useDayPlanSource: () => ({ busy: false, addToDayPlan: vi.fn(), addToDayPlanHidden: vi.fn() }),
}));
vi.mock("@/components/tickets/comment-mutation-context", () => ({
  useCommentMutation: () => ({ applyNode: mocks.applyNode, markDeleted: mocks.markDeleted }),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

const comment = (overrides: Partial<CommentData> = {}): CommentData => ({
  id: "c1",
  author: { id: "u1", name: "Ana" },
  body: "Root body",
  bodyJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Root body" }] }] },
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

const ui = (props: Partial<React.ComponentProps<typeof CommentItem>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CommentItem comment={comment()} workspaceId="w1" ticketKey="ENG-1" ticketId="t1" viewerId="u1" canEdit canDelete {...props} />
    </NextIntlClientProvider>,
  );

const openMenu = () => fireEvent.pointerDown(screen.getByRole("button", { name: en.tickets.moreActions }), { button: 0, ctrlKey: false });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.update.mockResolvedValue({ ok: true, data: comment({ body: "Edited body" }) });
  mocks.remove.mockResolvedValue({ ok: true, data: {} });
  mocks.react.mockResolvedValue({ ok: true, data: comment() });
  mocks.addToTodo.mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe("CommentItem live mode", () => {
  it("updates through the server action and applies the returned node", async () => {
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.editComment }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.save }));
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith({
        workspaceId: "w1",
        key: "ENG-1",
        commentId: "c1",
        body: "Root body",
        bodyJson: expect.objectContaining({ type: "doc" }),
      }),
    );
    expect(mocks.applyNode).toHaveBeenCalledWith(expect.objectContaining({ id: "c1" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.commentUpdated);
  });

  it("shows inline server errors from a failed edit", async () => {
    mocks.update.mockResolvedValueOnce({ ok: false, error: { message: "Too long" } });
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.editComment }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.save }));
    expect(await screen.findByText("Too long")).toBeTruthy();
  });

  it("deletes through the server and marks the tombstone", async () => {
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.deleteComment }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.delete }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", commentId: "c1" }));
    expect(mocks.markDeleted).toHaveBeenCalledWith("c1");
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.commentDeletedToast);
  });

  it("toasts a failed delete", async () => {
    mocks.remove.mockResolvedValueOnce({ ok: false, error: { message: "Locked" } });
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.deleteComment }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.delete }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Locked"));
  });

  it("toggles a reaction through the server action", async () => {
    ui();
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.reactToComment }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.reactWithEmoji.replace("{emoji}", "👍") }));
    await waitFor(() => expect(mocks.react).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", commentId: "c1", emoji: "👍" }));
    expect(mocks.applyNode).toHaveBeenCalledTimes(1);
  });

  it("copies the canonical ticket permalink", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.copyCommentLink }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("?comment=c1#comment-c1")));
  });

  it("adds the comment to the to-do list in live mode", async () => {
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(en.todos.addToTodo) }));
    expect(mocks.addToTodo).toHaveBeenCalledWith("comment", "c1");
  });
});
