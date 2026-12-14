// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommentData } from "@/lib/comments/types";
import en from "@/messages/en.json";

const listCommentsPageAction = vi.fn();
const listRepliesPageAction = vi.fn();
let fakeCreated: CommentData | null = null;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/app/actions/comments", () => ({
  listCommentsPageAction: (...args: unknown[]) => listCommentsPageAction(...args),
  listRepliesPageAction: (...args: unknown[]) => listRepliesPageAction(...args),
  createCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
  toggleReactionAction: vi.fn(),
}));
vi.mock("@/components/issues/comment-composer", () => ({
  CommentComposer: ({ onSuccess }: { onSuccess?: (node: CommentData) => void }) => (
    <button type="button" onClick={() => fakeCreated && onSuccess?.(fakeCreated)}>
      Post fake comment
    </button>
  ),
}));

import { CommentThread } from "@/components/issues/comment-thread";

function node(id: string, body: string, createdAt: string, extra: Partial<CommentData> = {}): CommentData {
  return {
    id,
    author: { id: "u1", name: "Ana" },
    body,
    createdAt,
    replies: [],
    ...extra,
  };
}

const threadRoot = node("root-1", "thread root", "2026-01-03T00:00:00.000Z", {
  replyCount: 5,
  repliesNextCursor: "reply-cursor-1",
  replies: [node("reply-3", "reply 3", "2026-01-03T03:00:00.000Z"), node("reply-4", "reply 4", "2026-01-03T04:00:00.000Z")],
});
const page1 = [threadRoot, node("root-2", "second root", "2026-01-02T00:00:00.000Z")];

function renderThread() {
  render(
    <NextIntlClientProvider locale="en" messages={{ issues: en.issues, common: en.common, errors: en.errors }}>
      <CommentThread comments={page1} workspaceId="ws-1" issueKey="ENG-1" viewerId="u1" nextCursor="cursor-1" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  listCommentsPageAction.mockReset();
  listRepliesPageAction.mockReset();
  fakeCreated = null;
});
afterEach(() => cleanup());

describe("CommentThread paging", () => {
  it("loads older roots on demand and hides the button at the end", async () => {
    listCommentsPageAction.mockResolvedValue({
      ok: true,
      data: { roots: [node("root-0", "oldest root", "2026-01-01T00:00:00.000Z")], nextCursor: null, hasMore: false },
    });
    renderThread();
    expect(screen.queryByText("oldest root")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: en.issues.showOlderComments }));
    expect(await screen.findByText("oldest root")).toBeTruthy();
    expect(listCommentsPageAction).toHaveBeenCalledWith({ workspaceId: "ws-1", key: "ENG-1", cursor: "cursor-1" });
    await waitFor(() => expect(screen.queryByRole("button", { name: en.issues.showOlderComments })).toBeNull());
  });

  it("shows the latest 2 replies collapsed and expands to all replies", async () => {
    listRepliesPageAction.mockResolvedValue({
      ok: true,
      data: {
        replies: [
          node("reply-0", "reply 0", "2026-01-03T00:00:00.000Z"),
          node("reply-1", "reply 1", "2026-01-03T01:00:00.000Z"),
          node("reply-2", "reply 2", "2026-01-03T02:00:00.000Z"),
        ],
        nextCursor: null,
        hasMore: false,
      },
    });
    renderThread();
    expect(screen.queryByText("reply 0")).toBeNull();
    expect(screen.getByText("reply 4")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: en.issues.viewAllReplies.replace("{count}", "5") }));
    expect(await screen.findByText("reply 0")).toBeTruthy();
    expect(screen.getByText("reply 4")).toBeTruthy();
    expect(listRepliesPageAction).toHaveBeenCalledWith({ workspaceId: "ws-1", key: "ENG-1", rootId: "root-1", cursor: "reply-cursor-1" });
    expect(screen.getByRole("button", { name: en.issues.showFewerReplies })).toBeTruthy();
  });

  it("inserts a freshly posted comment at the top without refetching", async () => {
    fakeCreated = node("root-new", "just posted", "2026-01-04T00:00:00.000Z");
    renderThread();
    fireEvent.click(screen.getByRole("button", { name: "Post fake comment" }));
    expect(await screen.findByText("just posted")).toBeTruthy();
    expect(listCommentsPageAction).not.toHaveBeenCalled();
  });
});
