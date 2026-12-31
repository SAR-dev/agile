// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WikiPageCommentThread } from "@/components/wiki/page-comment-thread";
import type { PageCommentView } from "@/lib/wiki/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  pin: vi.fn(),
  resolve: vi.fn(),
  react: vi.fn(),
  addToTodo: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ ws: "demo" }),
  usePathname: () => "/w/demo/wiki/DOCS/p1",
}));
vi.mock("@/app/actions/wiki-comments", () => ({
  addPageCommentAction: (input: unknown) => mocks.add(input),
  updatePageCommentAction: (input: unknown) => mocks.update(input),
  deletePageCommentAction: (input: unknown) => mocks.remove(input),
  pinPageCommentAction: (input: unknown) => mocks.pin(input),
  resolvePageCommentAction: (input: unknown) => mocks.resolve(input),
  togglePageCommentReactionAction: (input: unknown) => mocks.react(input),
}));
vi.mock("@/components/todos/use-add-to-todo", () => ({ useAddToTodo: () => ({ addToTodo: mocks.addToTodo, adding: false }) }));
vi.mock("@/components/day-plan/use-day-plan-source", () => ({
  useDayPlanSource: () => ({ busy: false, addToDayPlan: vi.fn(), addToDayPlanHidden: vi.fn() }),
}));
vi.mock("@/components/wiki/page-comment-composer", () => ({
  WikiCommentComposer: ({
    onSubmit,
    submitLabel,
    onCancel,
  }: {
    onSubmit: (bodyText: string, bodyJson: unknown, ids: string[]) => Promise<string | null>;
    submitLabel: string;
    onCancel?: () => void;
  }) => (
    <div>
      <button type="button" onClick={() => void onSubmit("Reply text", { type: "doc", content: [] }, [])}>
        {`submit-${submitLabel}`}
      </button>
      {onCancel ? (
        <button type="button" onClick={onCancel}>
          close-composer
        </button>
      ) : null}
    </div>
  ),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

const comment = (overrides: Partial<PageCommentView> = {}): PageCommentView =>
  ({
    id: "pc1",
    parentCommentId: null,
    authorId: "u1",
    author: "Ana",
    authorAvatarUrl: null,
    bodyText: "Wiki comment body",
    bodyJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Wiki comment body" }] }] },
    anchor: null,
    createdAt: "2026-01-02T00:00:00Z",
    editedAt: null,
    resolved: false,
  resolvedAt: null,
    resolvedBy: null,
    pinnedAt: null,
    pinnedBy: null,
    reactions: [],
    replies: [],
    replyCount: 0,
    ...overrides,
  }) as PageCommentView;

const ui = (props: Partial<React.ComponentProps<typeof WikiPageCommentThread>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <WikiPageCommentThread comment={comment()} workspaceId="w1" spaceKey="DOCS" pageId="p1" currentUserId="u1" canManage {...props} />
    </NextIntlClientProvider>,
  );

const openMenu = () => fireEvent.pointerDown(screen.getByRole("button", { name: en.tickets.moreActions }), { button: 0, ctrlKey: false });

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of [mocks.add, mocks.update, mocks.remove, mocks.pin, mocks.resolve, mocks.react]) {
    fn.mockResolvedValue({ ok: true, data: {} });
  }
  mocks.addToTodo.mockResolvedValue(undefined);
});
afterEach(() => cleanup());

describe("WikiPageCommentThread", () => {
  it("renders the comment body and author", () => {
    ui();
    expect(screen.getByText("Wiki comment body")).toBeTruthy();
    expect(screen.getByText("Ana")).toBeTruthy();
  });

  it("opens the reply composer and posts a reply", async () => {
    const onResolvedChange = vi.fn();
    ui({ onResolvedChange });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.replyToComment }));
    fireEvent.click(await screen.findByRole("button", { name: `submit-${en.tickets.reply}` }));
    await waitFor(() =>
      expect(mocks.add).toHaveBeenCalledWith({
        workspaceId: "w1",
        spaceKey: "DOCS",
        pageId: "p1",
        parentCommentId: "pc1",
        bodyText: "Reply text",
        bodyJson: { type: "doc", content: [] },
        attachmentIds: [],
      }),
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.wikiPage.replyAdded);

  });

  it("pins, closes, and deletes through the menu", async () => {
    const onPinnedChange = vi.fn();
    const onResolvedChange = vi.fn();
    ui({ onPinnedChange, onResolvedChange });
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.pinComment }));
    await waitFor(() => expect(mocks.pin).toHaveBeenCalledWith(expect.objectContaining({ pinned: true })));
    expect(onPinnedChange).toHaveBeenCalledWith(expect.objectContaining({ id: "pc1" }), true);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.closeThread }));
    await waitFor(() => expect(mocks.resolve).toHaveBeenCalledWith(expect.objectContaining({ resolved: true })));
    expect(onResolvedChange).toHaveBeenCalledWith(expect.objectContaining({ id: "pc1" }), true);
  });

  it("reopens a resolved thread from the button", async () => {
    ui({ comment: comment({ resolved: true, resolvedAt: "2026-01-03T00:00:00Z", resolvedBy: { id: "u1", name: "Ana" } as never }) });
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.reopenThread }));
    await waitFor(() => expect(mocks.resolve).toHaveBeenCalledWith(expect.objectContaining({ resolved: false })));
  });

  it("copies the permalink and reports clipboard failure", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("denied"));
    Object.assign(navigator, { clipboard: { writeText } });
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.copyCommentLink }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("?comment=pc1#comment-pc1")));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.commentLinkCopied);
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.copyCommentLink }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(en.errors.unexpected));
  });

  it("adds the comment to the to-do list", async () => {
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.todos.addToTodo }));
    expect(mocks.addToTodo).toHaveBeenCalledWith("page_comment", "pc1");
  });

  it("reacts with a picked emoji", async () => {
    ui({ comment: comment({ reactions: [{ emoji: "👍", count: 1, reacted: false } as never] }) });
    fireEvent.click(await screen.findByRole("button", { name: "React 👍, 1" }));
    await waitFor(() => expect(mocks.react).toHaveBeenCalledWith(expect.objectContaining({ emoji: "👍" })));
  });

  it("deletes after confirmation", async () => {
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.deleteComment }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.delete }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ workspaceId: "w1", spaceKey: "DOCS", pageId: "p1", commentId: "pc1" }));
  });

  it("reports a failed action with the server message", async () => {
    mocks.pin.mockResolvedValueOnce({ ok: false, error: { message: "Denied" } });
    ui();
    openMenu();
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.pinComment }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Denied"));
  });

  it("renders collapsed replies with a toggle", async () => {
    const reply = (id: string, text: string) =>
      comment({
        id,
        parentCommentId: "pc1",
        author: "Sam",
        bodyText: text,
        bodyJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
        replies: [],
        replyCount: 0,
        resolved: false,
      });
    const replies = [reply("pc2", "First reply"), reply("pc3", "Second reply"), reply("pc4", "Third reply")];
    ui({ comment: comment({ replies, replyCount: 3 }) });
    expect(screen.queryByText("First reply")).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.viewAllReplies.replace("{count}", "3") }));
    expect(screen.getByText("First reply")).toBeTruthy();
    expect(screen.getByText("Third reply")).toBeTruthy();
  });
});
