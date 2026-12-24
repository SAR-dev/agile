// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommentData } from "@/lib/comments/types";
import type { PageCommentView } from "@/lib/wiki/types";
import en from "@/messages/en.json";

const listCommentsPageAction = vi.fn();
const pinCommentAction = vi.fn();
const resolveCommentAction = vi.fn();
const deleteCommentAction = vi.fn();
const listPageCommentsAction = vi.fn();
const pinPageCommentAction = vi.fn();

vi.mock("@/app/actions/todos", () => ({ addSourceTodoAction: vi.fn() }));
vi.mock("@/app/actions/day-plan", () => ({}));
vi.mock("@/components/day-plan/use-day-plan-source", () => ({ useDayPlanSource: () => ({ busy: false, addToDayPlan: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ ws: "demo" }),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/actions/comments", () => ({
  listCommentsPageAction: (...args: unknown[]) => listCommentsPageAction(...args),
  listRepliesPageAction: vi.fn(),
  listClosedCommentsPageAction: vi.fn(),
  pinCommentAction: (...args: unknown[]) => pinCommentAction(...args),
  resolveCommentAction: (...args: unknown[]) => resolveCommentAction(...args),
  createCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
  deleteCommentAction: (...args: unknown[]) => deleteCommentAction(...args),
  toggleReactionAction: vi.fn(),
}));
vi.mock("@/app/actions/wiki-comments", () => ({
  listClosedPageCommentsAction: vi.fn(),
  listPageCommentsAction: (...args: unknown[]) => listPageCommentsAction(...args),
  pinPageCommentAction: (...args: unknown[]) => pinPageCommentAction(...args),
  resolvePageCommentAction: vi.fn(),
  addPageCommentAction: vi.fn(),
  deletePageCommentAction: vi.fn(),
  togglePageCommentReactionAction: vi.fn(),
  updatePageCommentAction: vi.fn(),
}));
vi.mock("@/components/tickets/comment-composer", () => ({ CommentComposer: () => null }));
vi.mock("@/components/wiki/page-comment-composer", () => ({ WikiCommentComposer: () => null }));

import { CommentThread } from "@/components/tickets/comment-thread";
import { WikiPageCommentsSection } from "@/components/wiki/page-comments";

const messages = {
  tickets: en.tickets,
  common: en.common,
  errors: en.errors,
  todos: en.todos,
  dayPlan: en.dayPlan,
  wikiPage: en.wikiPage,
};
const OLD = "2026-01-01T00:00:00.000Z";
const NEW = "2026-01-03T00:00:00.000Z";
const SAM = { id: "u2", name: "Sam Lee" };
const PIN = { pinnedAt: NEW, pinnedBy: SAM };

const ticketNode = (id: string, body: string, extra: Partial<CommentData> = {}): CommentData => ({
  id,
  author: { id: "u1", name: "Ana" },
  body,
  createdAt: NEW,
  replies: [],
  ...extra,
});

const wikiNode = (id: string, bodyText: string, extra: Partial<PageCommentView> = {}): PageCommentView => ({
  id,
  parentCommentId: null,
  authorId: "u1",
  author: "Ana",
  bodyText,
  bodyJson: {},
  anchor: null,
  resolved: false,
  resolvedAt: null,
  resolvedBy: null,
  pinnedAt: null,
  pinnedBy: null,
  createdAt: NEW,
  editedAt: null,
  reactions: [],
  replies: [],
  ...extra,
});

const page = <T,>(roots: T[], nextCursor: string | null = null) => ({
  ok: true,
  data: { roots, nextCursor, hasMore: nextCursor !== null, focus: null, closedCount: 0, pinned: null },
});

const wrap = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    {ui}
  </NextIntlClientProvider>
);

const block = () => document.querySelector<HTMLElement>('[data-slot="pinned-comment"]');
const copies = (text: string) => screen.queryAllByText(text).length;
/** Opens the "more" menu of one thread and picks an item. */
const choose = async (id: string, item: string) => {
  const row = document.getElementById(`comment-${id}`);
  if (!row) throw new Error(`no row ${id}`);
  fireEvent.keyDown(within(row).getByRole("button", { name: en.tickets.moreActions }), { key: "Enter" });
  fireEvent.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: item }));
};

beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

describe("the pinned thread on an ticket", () => {
  const thread = (props: Partial<ComponentProps<typeof CommentThread>> = {}) =>
    wrap(<CommentThread comments={[]} workspaceId="ws-1" ticketKey="ENG-1" viewerId="u1" canCloseOwn canPin {...props} />);

  it("renders once at the top, with who pinned it, and no empty state", () => {
    const pinned = ticketNode("p", "the decision", PIN);
    render(thread({ pinned }));
    expect(copies("the decision")).toBe(1);
    expect(block()?.textContent).toContain("Pinned by Sam Lee");
    expect(screen.queryByText(en.tickets.noComments)).toBeNull();
  });

  it("moves the pin and puts the old summary back in the list, once each", async () => {
    pinCommentAction.mockResolvedValue({ ok: true, data: PIN });
    render(thread({ pinned: ticketNode("a", "first summary", { ...PIN, createdAt: OLD }), comments: [ticketNode("b", "second summary")] }));
    await choose("b", en.tickets.pinComment);
    await waitFor(() => expect(block()?.textContent).toContain("second summary"));
    expect(pinCommentAction).toHaveBeenCalledWith({ workspaceId: "ws-1", key: "ENG-1", commentId: "b", pinned: true });
    expect(copies("first summary")).toBe(1);
    expect(copies("second summary")).toBe(1);
    expect(block()?.textContent).not.toContain("first summary");
    await waitFor(() => expect(document.activeElement?.id).toBe("comment-b"));
  });

  it("unpins back into the list", async () => {
    pinCommentAction.mockResolvedValue({ ok: true, data: { pinnedAt: null, pinnedBy: null } });
    render(thread({ pinned: ticketNode("a", "the decision", PIN) }));
    await choose("a", en.tickets.unpinComment);
    await waitFor(() => expect(block()).toBeNull());
    expect(copies("the decision")).toBe(1);
  });

  it("stays a single copy after older comments loaded it and the server refreshed", async () => {
    const old = ticketNode("old", "old decision", { createdAt: OLD });
    listCommentsPageAction.mockResolvedValue(page([old]));
    pinCommentAction.mockResolvedValue({ ok: true, data: PIN });
    const first = [ticketNode("b", "newer talk")];
    const view = render(thread({ comments: first, nextCursor: "next" }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.showOlderComments }));
    await screen.findByText("old decision");
    await choose("old", en.tickets.pinComment);
    await waitFor(() => expect(block()).not.toBeNull());
    expect(copies("old decision")).toBe(1);
    view.rerender(thread({ comments: [...first], nextCursor: "next", pinned: { ...old, ...PIN } }));
    expect(copies("old decision")).toBe(1);
    expect(block()?.textContent).toContain("old decision");
  });

  it("drops the listed copy when someone else pinned the thread", () => {
    const node = ticketNode("a", "the decision");
    const view = render(thread({ comments: [node] }));
    view.rerender(thread({ comments: [], pinned: { ...node, ...PIN } }));
    expect(copies("the decision")).toBe(1);
    expect(block()).not.toBeNull();
  });

  it("leaves the top when closed, since closing unpins", async () => {
    resolveCommentAction.mockResolvedValue({ ok: true, data: { resolvedAt: NEW, resolvedBy: SAM } });
    render(thread({ pinned: ticketNode("a", "the decision", PIN) }));
    await choose("a", en.tickets.closeThread);
    await waitFor(() => expect(block()).toBeNull());
    expect(copies("the decision")).toBe(0);
    expect(screen.getByRole("button", { name: "1 thread closed" })).toBeTruthy();
  });

  it("returns a deleted summary to the list as a tombstone", async () => {
    deleteCommentAction.mockResolvedValue({ ok: true, data: null });
    render(thread({ pinned: ticketNode("a", "the decision", PIN) }));
    await choose("a", en.tickets.deleteComment);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: /delete/i }));
    await waitFor(() => expect(block()).toBeNull());
    expect(screen.getByText(en.tickets.commentDeleted)).toBeTruthy();
  });

  it("offers no pin action to someone who may not", async () => {
    render(thread({ comments: [ticketNode("a", "talk")], canPin: false }));
    fireEvent.keyDown(screen.getByRole("button", { name: en.tickets.moreActions }), { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: en.tickets.pinComment })).toBeNull();
  });
});

describe("the pinned thread on a wiki page", () => {
  const section = (props: Partial<ComponentProps<typeof WikiPageCommentsSection>> = {}) =>
    wrap(
      <WikiPageCommentsSection comments={[]} workspaceId="ws-1" spaceKey="DOCS" pageId="page-1" currentUserId="u1" canManage {...props} />,
    );

  it("renders once even when the list still holds it", () => {
    const node = wikiNode("p", "the decision", PIN);
    render(section({ pinned: node, comments: [node] }));
    expect(copies("the decision")).toBe(1);
    expect(block()?.textContent).toContain("Pinned by Sam Lee");
  });

  it("stays a single copy when pinned from an older page", async () => {
    const old = wikiNode("old", "old decision", { createdAt: OLD });
    listPageCommentsAction.mockResolvedValue(page([old]));
    pinPageCommentAction.mockResolvedValue({ ok: true });
    const first = [wikiNode("b", "newer talk")];
    const view = render(section({ comments: first, nextCursor: "next" }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.showOlderComments }));
    await screen.findByText("old decision");
    await choose("old", en.tickets.pinComment);
    await waitFor(() => expect(pinPageCommentAction).toHaveBeenCalled());
    view.rerender(section({ comments: [...first], nextCursor: "next", pinned: { ...old, ...PIN } }));
    expect(copies("old decision")).toBe(1);
    expect(block()?.textContent).toContain("old decision");
    // The refresh went back to page one, so older comments can be asked for again.
    expect(screen.getByRole("button", { name: en.tickets.showOlderComments })).toBeTruthy();
  });

  it("keeps an unpinned old thread on screen when page one does not hold it", async () => {
    const node = wikiNode("old", "old decision", { createdAt: OLD, ...PIN });
    pinPageCommentAction.mockResolvedValue({ ok: true });
    listPageCommentsAction.mockResolvedValue(page([{ ...node, pinnedAt: null, pinnedBy: null }]));
    const view = render(section({ pinned: node }));
    await choose("old", en.tickets.unpinComment);
    await waitFor(() => expect(pinPageCommentAction).toHaveBeenCalled());
    view.rerender(section({ comments: [], pinned: null }));
    await waitFor(() => expect(block()).toBeNull());
    expect(copies("old decision")).toBe(1);
  });

  it("offers pinning to space admins only", async () => {
    render(section({ comments: [wikiNode("a", "talk")], canManage: false }));
    fireEvent.keyDown(screen.getByRole("button", { name: en.tickets.moreActions }), { key: "Enter" });
    const menu = await screen.findByRole("menu");
    expect(within(menu).queryByRole("menuitem", { name: en.tickets.pinComment })).toBeNull();
  });
});
