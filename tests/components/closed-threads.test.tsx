// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ComponentProps } from "react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommentData } from "@/lib/comments/types";
import type { PageCommentView } from "@/lib/wiki/types";
import en from "@/messages/en.json";

const listClosedCommentsPageAction = vi.fn();
const resolveCommentAction = vi.fn();
const listClosedPageCommentsAction = vi.fn();
const listPageCommentsAction = vi.fn();
const resolvePageCommentAction = vi.fn();
let search = "";

vi.mock("@/app/actions/todos", () => ({ addSourceTodoAction: vi.fn() }));
vi.mock("@/app/actions/day-plan", () => ({}));
vi.mock("@/components/day-plan/use-day-plan-source", () => ({ useDayPlanSource: () => ({ busy: false, addToDayPlan: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ ws: "demo" }),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("@/app/actions/comments", () => ({
  listCommentsPageAction: vi.fn(),
  listRepliesPageAction: vi.fn(),
  listClosedCommentsPageAction: (...args: unknown[]) => listClosedCommentsPageAction(...args),
  resolveCommentAction: (...args: unknown[]) => resolveCommentAction(...args),
  createCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
  toggleReactionAction: vi.fn(),
}));
vi.mock("@/app/actions/wiki-comments", () => ({
  listClosedPageCommentsAction: (...args: unknown[]) => listClosedPageCommentsAction(...args),
  listPageCommentsAction: (...args: unknown[]) => listPageCommentsAction(...args),
  resolvePageCommentAction: (...args: unknown[]) => resolvePageCommentAction(...args),
  addPageCommentAction: vi.fn(),
  deletePageCommentAction: vi.fn(),
  togglePageCommentReactionAction: vi.fn(),
  updatePageCommentAction: vi.fn(),
}));
vi.mock("@/components/tickets/comment-composer", () => ({ CommentComposer: () => null }));
vi.mock("@/components/wiki/page-comment-composer", () => ({ WikiCommentComposer: () => null }));

import { CommentThread } from "@/components/tickets/comment-thread";
import { InlineCommentAnchors } from "@/components/wiki/inline-comment-anchors";
import { WikiPageCommentsSection } from "@/components/wiki/page-comments";

const messages = {
  tickets: en.tickets,
  common: en.common,
  errors: en.errors,
  todos: en.todos,
  dayPlan: en.dayPlan,
  wikiPage: en.wikiPage,
};
const ONE_CLOSED = "1 thread closed";
const AT = "2026-01-03T00:00:00.000Z";

const ticketNode = (id: string, body: string, extra: Partial<CommentData> = {}): CommentData => ({
  id,
  author: { id: "u1", name: "Ana" },
  body,
  createdAt: AT,
  replies: [],
  ...extra,
});
const closedTicketNode = ticketNode("closed-1", "settled question", { resolvedAt: AT, resolvedBy: { id: "u2", name: "Sam Lee" } });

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
  createdAt: AT,
  editedAt: null,
  reactions: [],
  replies: [],
  ...extra,
});
const closedWikiNode = wikiNode("closed-1", "settled question", {
  resolved: true,
  resolvedAt: AT,
  resolvedBy: { id: "u2", name: "Sam Lee" },
});

const closedPage = <T,>(roots: T[]) => ({ ok: true, data: { roots, nextCursor: null, hasMore: false, focus: null } });

const wrap = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    {ui}
  </NextIntlClientProvider>
);
const summary = (name = ONE_CLOSED) => screen.getByRole("button", { name });
const openMenu = async () => {
  fireEvent.keyDown(screen.getByRole("button", { name: en.tickets.moreActions }), { key: "Enter" });
  return screen.findByRole("menu");
};

const scrollIntoView = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  Element.prototype.scrollIntoView = scrollIntoView;
  search = "";
});
afterEach(() => cleanup());

describe("closed threads on an ticket", () => {
  const thread = (props: Partial<ComponentProps<typeof CommentThread>> = {}) =>
    wrap(<CommentThread comments={[]} workspaceId="ws-1" ticketKey="ENG-1" viewerId="u1" canCloseOwn {...props} />);

  it("reads closed threads only when the line is opened, and folds them again", async () => {
    listClosedCommentsPageAction.mockResolvedValue(closedPage([closedTicketNode]));
    render(thread({ closedCount: 1 }));
    expect(screen.queryByText(en.tickets.noComments)).toBeNull();
    expect(listClosedCommentsPageAction).not.toHaveBeenCalled();
    expect(summary().getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(summary());
    expect(await screen.findByText("settled question")).toBeTruthy();
    expect(screen.getByText("Closed by Sam Lee")).toBeTruthy();
    expect(summary().getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(summary());
    expect(screen.queryByText("settled question")).toBeNull();
  });

  it("opens the line and scrolls to a permalink in a closed thread", async () => {
    const focused = { ...closedTicketNode, replies: [ticketNode("reply-1", "the linked reply")], replyCount: 1 };
    listClosedCommentsPageAction.mockResolvedValue(closedPage([focused]));
    render(thread({ closedCount: 1, focus: { rootId: "closed-1", commentId: "reply-1", closed: true } }));
    expect(await screen.findByText("the linked reply")).toBeTruthy();
    expect(listClosedCommentsPageAction).toHaveBeenCalledWith({ workspaceId: "ws-1", key: "ENG-1", commentId: "reply-1" });
    await waitFor(() => expect(scrollIntoView).toHaveBeenCalled());
    expect(document.getElementById("comment-reply-1")?.getAttribute("data-highlighted")).toBe("true");
  });

  it("closes from the menu, moves focus to the line, and reopens", async () => {
    resolveCommentAction.mockResolvedValueOnce({ ok: true, data: { resolvedAt: AT, resolvedBy: { id: "u1", name: "Ana" } } });
    listClosedCommentsPageAction.mockResolvedValue(closedPage([{ ...closedTicketNode, id: "root-1", body: "open question" }]));
    render(thread({ comments: [ticketNode("root-1", "open question")] }));

    const menu = await openMenu();
    fireEvent.click(within(menu).getByRole("menuitem", { name: en.tickets.closeThread }));
    await waitFor(() => expect(screen.queryByText("open question")).toBeNull());
    expect(resolveCommentAction).toHaveBeenCalledWith({ workspaceId: "ws-1", key: "ENG-1", commentId: "root-1", resolved: true });
    await waitFor(() => expect(document.activeElement).toBe(summary()));

    fireEvent.click(summary());
    resolveCommentAction.mockResolvedValueOnce({ ok: true, data: { resolvedAt: null, resolvedBy: null } });
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.reopenThread }));
    await waitFor(() => expect(screen.queryByRole("button", { name: ONE_CLOSED })).toBeNull());
    expect(screen.getByText("open question")).toBeTruthy();
    expect(screen.queryByText(/Closed by/)).toBeNull();
    expect(document.activeElement?.id).toBe("comment-root-1");
  });

  it("offers neither close nor reopen to someone who may not", async () => {
    listClosedCommentsPageAction.mockResolvedValue(closedPage([closedTicketNode]));
    render(thread({ comments: [ticketNode("root-1", "open question")], closedCount: 1, viewerId: "u9" }));
    const menu = await openMenu();
    expect(within(menu).queryByRole("menuitem", { name: en.tickets.closeThread })).toBeNull();
    fireEvent.keyDown(menu, { key: "Escape" });
    fireEvent.click(summary());
    expect(await screen.findByText("settled question")).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.tickets.reopenThread })).toBeNull();
  });
});

describe("closed threads on a wiki page", () => {
  const section = (props: Partial<ComponentProps<typeof WikiPageCommentsSection>> = {}) =>
    wrap(
      <WikiPageCommentsSection
        comments={[]}
        workspaceId="ws-1"
        spaceKey="DOCS"
        pageId="page-1"
        currentUserId="u1"
        canManage={false}
        {...props}
      />,
    );

  it("expands and collapses, with Reopen on the author's own thread", async () => {
    listClosedPageCommentsAction.mockResolvedValue(closedPage([closedWikiNode]));
    render(section({ closedCount: 1 }));
    fireEvent.click(summary());
    expect(await screen.findByText("settled question")).toBeTruthy();
    expect(screen.getByText("Closed by Sam Lee")).toBeTruthy();
    expect(screen.getByRole("button", { name: en.tickets.reopenThread })).toBeTruthy();
    fireEvent.click(summary());
    expect(screen.queryByText("settled question")).toBeNull();
  });

  it("opens the line for a permalink to a closed thread", async () => {
    search = "comment=closed-1";
    listClosedPageCommentsAction.mockResolvedValue(closedPage([closedWikiNode]));
    render(section({ closedCount: 1, focus: { rootId: "closed-1", commentId: "closed-1", closed: true } }));
    expect(await screen.findByText("settled question")).toBeTruthy();
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("opens the line when an inline marker asks for its thread", async () => {
    listClosedPageCommentsAction.mockResolvedValue(closedPage([closedWikiNode]));
    const view = render(section({ closedCount: 1 }));
    view.rerender(section({ closedCount: 1, reveal: { id: "closed-1" } }));
    expect(await screen.findByText("settled question")).toBeTruthy();
    expect(listClosedPageCommentsAction).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      spaceKey: "DOCS",
      pageId: "page-1",
      commentId: "closed-1",
    });
    await waitFor(() => expect(document.activeElement?.id).toBe("comment-closed-1"));
  });

  it("keeps a reopened thread on screen when the refreshed first page does not hold it", async () => {
    listClosedPageCommentsAction.mockResolvedValue(closedPage([closedWikiNode]));
    resolvePageCommentAction.mockResolvedValue({ ok: true });
    listPageCommentsAction.mockResolvedValue(closedPage([wikiNode("closed-1", "settled question")]));
    const view = render(section({ closedCount: 1 }));
    fireEvent.click(summary());
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.reopenThread }));
    // What `router.refresh()` brings: an empty first page and no closed threads.
    await waitFor(() => expect(resolvePageCommentAction).toHaveBeenCalled());
    listClosedPageCommentsAction.mockResolvedValue(closedPage([]));
    view.rerender(section({ comments: [], closedCount: 0 }));
    expect(await screen.findByText("settled question")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("Closed by Sam Lee")).toBeNull());
  });
});

const anchors = [{ id: "closed-1", anchor: { from: 0, to: 5, quote: "alpha" }, resolved: true }];

function AnchoredPage({ onOpenClosed }: { onOpenClosed: (id: string) => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={ref}>alpha beta</div>
      <InlineCommentAnchors containerRef={ref} comments={anchors} html="x" onOpenClosed={onOpenClosed} />
    </>
  );
}

describe("inline markers of closed threads", () => {
  it("asks for the thread by click and by keyboard", () => {
    const onOpenClosed = vi.fn();
    render(wrap(<AnchoredPage onOpenClosed={onOpenClosed} />));
    const mark = screen.getByRole("button", { name: en.wikiPage.openAnchorComment });
    fireEvent.click(mark);
    fireEvent.keyDown(mark, { key: "Enter" });
    expect(onOpenClosed.mock.calls).toEqual([["closed-1"], ["closed-1"]]);
  });
});
