// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import type { ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommentThread } from "@/components/tickets/comment-thread";
import type { CommentData } from "@/lib/comments/types";
import en from "@/messages/en.json";

vi.mock("@/app/actions/todos", () => ({ addSourceTodoAction: vi.fn() }));
vi.mock("@/app/actions/day-plan", () => ({}));
vi.mock("@/components/day-plan/use-day-plan-source", () => ({ useDayPlanSource: () => ({ busy: false, addToDayPlan: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ ws: "demo" }),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/app/actions/comments", () => ({
  listCommentsPageAction: vi.fn(),
  listRepliesPageAction: vi.fn(),
  listClosedCommentsPageAction: vi.fn(),
  resolveCommentAction: vi.fn(),
  createCommentAction: vi.fn(),
  updateCommentAction: vi.fn(),
  deleteCommentAction: vi.fn(),
  toggleReactionAction: vi.fn(),
}));
vi.mock("@/components/tickets/comment-composer", () => ({
  CommentComposer: ({ compact, parentId }: { compact?: boolean; parentId?: string }) => (
    <div data-testid={compact ? `reply-composer-${parentId}` : "root-composer"}>composer</div>
  ),
}));

const root: CommentData = {
  id: "c1",
  author: { id: "u1", name: "Demo Owner" },
  body: "Root comment",
  bodyJson: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Root comment" }] }] },
  createdAt: "2026-12-28T10:00:00.000Z",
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
};

function wrap(node: React.ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      {node}
    </NextIntlClientProvider>
  );
}

function thread(props: Partial<ComponentProps<typeof CommentThread>> = {}) {
  return wrap(<CommentThread comments={[root]} workspaceId="ws-1" ticketKey="ENG-1" viewerId="u2" canCloseOwn {...props} />);
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => cleanup());

describe("comment composer permission gating", () => {
  it("shows the root composer and reply action when the viewer may comment", () => {
    render(thread());
    expect(screen.getByTestId("root-composer")).toBeTruthy();
    expect(screen.getByRole("button", { name: en.tickets.replyToComment })).toBeTruthy();
  });

  it("hides the root composer and reply action for read-only viewers", () => {
    render(thread({ canComment: false }));
    expect(screen.queryByTestId("root-composer")).toBeNull();
    expect(screen.queryByRole("button", { name: en.tickets.replyToComment })).toBeNull();
    expect(screen.getByText(en.common.readOnlyReasonComments)).toBeTruthy();
    expect(screen.getByText("Root comment")).toBeTruthy();
  });
});
