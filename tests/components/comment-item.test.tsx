// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentItem } from "@/components/tickets/comment-item";
import type { CommentData } from "@/lib/comments/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ addToTodo: vi.fn(), toastError: vi.fn(), toastSuccess: vi.fn() }));

vi.mock("@/components/todos/use-add-to-todo", () => ({ useAddToTodo: () => ({ addToTodo: mocks.addToTodo, adding: false }) }));
vi.mock("@/components/day-plan/use-day-plan-source", () => ({
  useDayPlanSource: () => ({ busy: false, addToDayPlan: vi.fn(), addToDayPlanHidden: vi.fn() }),
}));
vi.mock("@/app/actions/comments", () => ({
  deleteCommentAction: vi.fn(),
  toggleReactionAction: vi.fn(),
  updateCommentAction: vi.fn(),
}));
vi.mock("@/app/actions/attachments", () => ({ linkCommentAttachmentsAction: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }));
vi.mock("@/components/tickets/comment-composer", () => ({
  CommentComposer: ({ onSubmit }: { onSubmit?: (body: string) => void }) => (
    <button type="button" onClick={() => onSubmit?.("typed reply")}>
      stub-send-reply
    </button>
  ),
}));

const bodyJson = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Root body" }] }],
};

const comment = (overrides: Partial<CommentData> = {}): CommentData => ({
  id: "c1",
  author: { id: "u1", name: "Ana" },
  body: "Root body",
  bodyJson,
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
    <NextIntlClientProvider
      locale="en"
      messages={{ tickets: en.tickets, common: en.common, errors: en.errors, todos: en.todos, dayPlan: en.dayPlan, editor: en.editor }}
    >
      <CommentItem comment={comment()} {...props} />
    </NextIntlClientProvider>,
  );

const openMenu = () => fireEvent.pointerDown(screen.getByRole("button", { name: en.tickets.moreActions }), { button: 0, ctrlKey: false });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.addToTodo.mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe("CommentItem (showcase callbacks)", () => {
  it("renders the body and author", () => {
    ui();
    expect(screen.getByText("Root body")).toBeTruthy();
    expect(screen.getByText("Ana")).toBeTruthy();
  });

  it("shows the deleted tombstone for a deleted comment", () => {
    ui({ comment: comment({ deletedAt: "2026-01-03T00:00:00Z" }) });
    expect(screen.getByText(en.tickets.commentDeleted)).toBeTruthy();
    expect(screen.queryByText("Root body")).toBeNull();
  });

  it("replies through the composer and reports the body", async () => {
    const onReply = vi.fn();
    ui({ onReply });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.replyToComment }));
    fireEvent.click(await screen.findByRole("button", { name: "stub-send-reply" }));
    expect(onReply).toHaveBeenCalledWith("typed reply");
    expect(screen.queryByRole("button", { name: "stub-send-reply" })).toBeNull();
  });

  it("edits through the menu and saves back to the view", async () => {
    const onEdit = vi.fn();
    ui({ onEdit });
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.editComment }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.save }));
    await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Root body")).toBeTruthy();
  });

  it("deletes through the menu confirmation", async () => {
    const onDelete = vi.fn();
    ui({ onDelete });
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.deleteComment }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.delete }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    expect(screen.getByText(en.tickets.commentDeleted)).toBeTruthy();
  });

  it("reacts with a picked emoji", async () => {
    const onReact = vi.fn();
    ui({ onReact });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.reactToComment }));
    const emoji = en.tickets.reactWithEmoji.replace("{emoji}", "👍");
    fireEvent.click(await screen.findByRole("button", { name: emoji }));
    expect(onReact).toHaveBeenCalledWith("👍");
  });

  it("pins and closes through the menu when callbacks are given", async () => {
    const onSetPinned = vi.fn();
    const onSetResolved = vi.fn();
    ui({ onSetPinned, onSetResolved });
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.pinComment }));
    expect(onSetPinned).toHaveBeenCalledWith("c1", true);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.closeThread }));
    expect(onSetResolved).toHaveBeenCalledWith("c1", true);
  });

  it("adds to the to-do list from the menu", async () => {
    ui({ workspaceId: "w1", ticketKey: "ENG-1" });
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.todos.addToTodo }));
    expect(mocks.addToTodo).toHaveBeenCalledWith("comment", "c1");
  });

  it("lists replies and toggles the thread", async () => {
    const onToggleReplies = vi.fn();
    const reply = (id: string) =>
      comment({
        id,
        body: `Reply ${id}`,
        bodyJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: `Reply ${id}` }] }] },
        replies: [],
        replyCount: 0,
      });
    ui({ comment: comment({ replies: [reply("c2"), reply("c3"), reply("c4")], replyCount: 3 }), onToggleReplies });
    expect(await screen.findByText("Reply c4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.viewAllReplies.replace("{count}", "3") }));
    expect(onToggleReplies).toHaveBeenCalledWith("c1");
  });
});
