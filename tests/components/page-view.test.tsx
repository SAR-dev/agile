// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import type * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  linkTicket: vi.fn(),
  restorePage: vi.fn(),
  toggleReaction: vi.fn(),
  addLabel: vi.fn(),
  removeLabel: vi.fn(),
}));

// Stand-ins for heavy sibling widgets: they keep the integration checks (props,
// visibility, callbacks) without pulling comment composers or upload queues into jsdom.
function PageActionsStub({ fullWidth, onToggleFullWidth }: { fullWidth: boolean; onToggleFullWidth: () => void }) {
  return (
    <button type="button" aria-label="Toggle reading width" aria-pressed={fullWidth} onClick={onToggleFullWidth}>
      width
    </button>
  );
}

function CommentsSlotStub({
  comments,
  pinned,
  reveal,
  canManage,
}: {
  comments: { id: string; bodyText: string }[];
  pinned?: { id: string; bodyText: string } | null;
  reveal?: { id: string } | null;
  canManage: boolean;
}) {
  const t = useTranslations("wikiPage");
  return (
    <div data-slot="comments-slot" data-reveal={reveal?.id ?? ""} data-can-manage={String(canManage)}>
      {comments.length === 0 && !pinned ? <p>{t("noComments")}</p> : null}
      {pinned ? <p>{`Pinned: ${pinned.bodyText}`}</p> : null}
      {comments.map((comment) => (
        <p key={comment.id}>{comment.bodyText}</p>
      ))}
    </div>
  );
}

function AttachmentsStub({
  attachments,
  canEdit,
  canModerate,
}: {
  attachments: { id: string; name: string }[];
  canEdit: boolean;
  canModerate: boolean;
}) {
  return (
    <div data-slot="attachments-stub" data-can-moderate={String(canModerate)}>
      {attachments.map((attachment) => (
        <span key={attachment.id}>{attachment.name}</span>
      ))}
      {canEdit ? <button type="button">Add attachment</button> : null}
    </div>
  );
}

function TicketSearchStub({ onPick }: { onPick: (ticket: { projectKey: string; number: number }) => void }) {
  return (
    <button type="button" onClick={() => onPick({ projectKey: "ENG", number: 13 })}>
      Pick ENG-13
    </button>
  );
}

function LightboxStub({
  items,
  index,
  open,
  onOpenChange,
}: {
  items: { name: string }[];
  index: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!open) return null;
  return (
    <div role="dialog" aria-label="Image preview">
      <p>{items[index]?.name}</p>
      <button type="button" onClick={() => onOpenChange(false)}>
        Close preview
      </button>
    </div>
  );
}

vi.mock("next/dynamic", () => ({ default: () => PageActionsStub }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: m.refresh, push: m.push }),
  useParams: () => ({ ws: "acme" }),
}));
vi.mock("sonner", () => ({ toast: { success: m.toastSuccess, error: m.toastError } }));
vi.mock("@/app/actions/wiki-pages", () => ({
  addPageLabelAction: m.addLabel,
  linkTicketToPageAction: m.linkTicket,
  removePageLabelAction: m.removeLabel,
  restorePageAction: m.restorePage,
  togglePageReactionAction: m.toggleReaction,
}));
vi.mock("@/components/wiki/page-comment-composer", () => ({
  CommentMaxFiles: { Provider: ({ children }: { children: React.ReactNode }) => <>{children}</> },
}));
vi.mock("@/components/wiki/page-comments", () => ({ WikiPageCommentsSection: CommentsSlotStub }));
vi.mock("@/components/wiki/anchor-comment-dialog", () => ({ AnchorCommentDialog: () => null }));
vi.mock("@/components/tickets/use-ticket-file-drop", () => ({
  useFileDrop: () => ({
    uploads: { items: [], done: [], add: vi.fn() },
    dropActive: false,
    onDragEnter: () => {},
    onDragOver: () => {},
    onDragLeave: () => {},
    onDrop: () => {},
  }),
}));
vi.mock("@/components/tickets/ticket-attachments-section", () => ({ TicketAttachmentsSection: AttachmentsStub }));
vi.mock("@/components/tickets/inline-ticket-search", () => ({ InlineTicketSearch: TicketSearchStub }));
vi.mock("@/components/tickets/lightbox", () => ({ Lightbox: LightboxStub, toLightboxItem: (item: object) => item }));

import { PageViewClient } from "@/components/wiki/page-view";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const ATTACHMENT_ID = "11111111-1111-4111-8111-111111111111";

const baseProps: React.ComponentProps<typeof PageViewClient> = {
  workspaceSlug: "acme",
  workspaceId: "ws-1",
  spaceKey: "ENG",
  spaceName: "Engineering",
  pageId: "p-1",
  breadcrumb: [
    { label: "Acme", href: "/w/acme" },
    { label: "Engineering", href: "/w/acme/wiki/ENG" },
    { label: "Onboarding", href: "/w/acme/wiki/ENG/p-0" },
  ],
  title: "Onboarding handbook",
  initialHtml:
    '<h2>Getting started</h2><p>Welcome to the team. See <span data-ticket data-project-key="ENG" data-number="12">ENG-12</span> and <span data-ticket data-project-key="OPS" data-number="99">OPS-99</span>.</p><h2>Security</h2><p>Rotate your keys.</p><h2>Support</h2><p>Ask in chat.</p>',
  version: 3,
  editor: "Ana Cruz",
  editorId: "u-ana",
  updated: "2h ago",
  updatedAt: "2026-12-20T10:00:00.000Z",
  updatedTitle: "Dec 20, 2026, 10:00 AM",
  archived: false,
  canEdit: true,
  canManage: true,
  ownerId: "u-ana",
  ownerName: "Ana Cruz",
  verificationState: "unverified",
  verifiedDateLabel: null,
  canClearVerification: false,
  watching: false,
  watchCount: 4,
  starred: false,
  inheritSpaceAccess: true,
  pagePermissions: [],
  viewCount: 12,
  reactions: [
    { emoji: "👍", count: 2, reacted: false },
    { emoji: "🎉", count: 0, reacted: false },
  ],
  members: [{ id: "u-ana", name: "Ana Cruz", email: "ana@example.test" }],
  hasDraft: false,
  relatedTickets: [
    {
      key: "ENG-12",
      projectKey: "ENG",
      number: 12,
      title: "Fix login redirect",
      status: "in_progress",
      statusName: "In progress",
      category: "doing",
    },
  ],
  backlinks: [{ id: "p-9", title: "Release checklist", spaceKey: "OPS" }],
  labels: ["onboarding", "handbook"],
  attachments: [
    {
      id: ATTACHMENT_ID,
      name: "diagram.png",
      sizeBytes: 1024,
      mimeType: "image/png",
      kind: "image",
      downloadUrl: `/api/attachments/${ATTACHMENT_ID}/download`,
      uploadedBy: { id: "u-ana", name: "Ana Cruz" },
      createdAt: "2026-12-20T10:00:00.000Z",
    },
  ],
  comments: [
    {
      id: "c-1",
      parentCommentId: null,
      authorId: "u-ana",
      author: "Ana Cruz",
      bodyText: "Looks good to me",
      bodyJson: {},
      anchor: null,
      resolved: false,
      resolvedAt: null,
      resolvedBy: null,
      pinnedAt: null,
      pinnedBy: null,
      createdAt: "2026-12-20T10:00:00.000Z",
      editedAt: null,
      reactions: [],
      replies: [],
    },
  ],
  commentsPinned: {
    id: "c-pin",
    parentCommentId: null,
    authorId: "u-ana",
    author: "Ana Cruz",
    bodyText: "Read this first",
    bodyJson: {},
    anchor: null,
    resolved: false,
    resolvedAt: null,
    resolvedBy: null,
    pinnedAt: "2026-12-20T10:00:00.000Z",
    pinnedBy: { id: "u-ana", name: "Ana Cruz" },
    createdAt: "2026-12-20T10:00:00.000Z",
    editedAt: null,
    reactions: [],
    replies: [],
  },
  currentUserId: "u-ana",
};

const wrap = (ui: React.ReactNode, locale: "en" | "ja" = "en") => (
  <NextIntlClientProvider locale={locale} messages={locale === "ja" ? ja : en}>
    {ui}
  </NextIntlClientProvider>
);

const renderView = (overrides: Partial<React.ComponentProps<typeof PageViewClient>> = {}, locale: "en" | "ja" = "en") =>
  render(wrap(<PageViewClient {...baseProps} {...overrides} />, locale));

const fail = (message: string) => ({ ok: false as const, error: { code: "forbidden" as const, message } });

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  class StaticIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  }
  vi.stubGlobal("IntersectionObserver", StaticIntersectionObserver);
});

beforeEach(() => {
  vi.resetAllMocks();
  m.linkTicket.mockResolvedValue({ ok: true, data: { key: "ENG-13" } });
  m.restorePage.mockResolvedValue({ ok: true });
  m.toggleReaction.mockResolvedValue({ ok: true, data: [{ emoji: "👍", count: 3, reacted: true }] });
  m.addLabel.mockResolvedValue({ ok: true, data: ["handbook", "onboarding", "new-label"] });
  m.removeLabel.mockResolvedValue({ ok: true, data: ["handbook"] });
});

afterEach(() => cleanup());

describe("published page rendering", () => {
  it("shows the title, breadcrumb, metadata, content, outline and comments slot", () => {
    const { container } = renderView();

    expect(screen.getByRole("heading", { level: 1, name: "Onboarding handbook" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Engineering" }).getAttribute("href")).toBe("/w/acme/wiki/ENG");

    expect(screen.getByText("Edited by")).toBeTruthy();
    expect(screen.getByText("Ana Cruz")).toBeTruthy();
    const time = container.querySelector("time");
    expect(time?.getAttribute("datetime")).toBe(baseProps.updatedAt);
    expect(time?.getAttribute("title")).toBe(baseProps.updatedTitle);
    expect(time?.textContent).toBe("2h ago");
    expect(screen.getByText("12 views")).toBeTruthy();
    expect(screen.getByText("v3")).toBeTruthy();

    expect(screen.getByText(/Welcome to the team/)).toBeTruthy();
    expect(screen.getByText("Rotate your keys.")).toBeTruthy();
    const outlines = screen.getAllByRole("navigation", { name: en.wiki.onThisPage });
    expect(outlines.length).toBeGreaterThan(0);
    expect(within(outlines[0] as HTMLElement).getByRole("button", { name: "Getting started" })).toBeTruthy();

    expect(screen.getByText("Looks good to me")).toBeTruthy();
    expect(screen.getByText("Pinned: Read this first")).toBeTruthy();
    expect(screen.getByRole("button", { name: /React 👍, 2/ })).toBeTruthy();
  });

  it("shows the draft chip when a draft exists and jumps to an outline heading", () => {
    const pushState = vi.spyOn(window.history, "pushState");
    renderView({ hasDraft: true });

    expect(screen.getByText(en.wikiPage.draft)).toBeTruthy();
    const outline = screen.getAllByRole("navigation", { name: en.wiki.onThisPage })[0] as HTMLElement;
    fireEvent.click(within(outline).getByRole("button", { name: "Security" }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(pushState).toHaveBeenCalledWith(null, "", "#security");
    pushState.mockRestore();
  });

  it("decorates ticket chips from live related-ticket data and marks missing ones", () => {
    const { container } = renderView();
    const chip = container.querySelector('[data-ticket][data-project-key="ENG"][data-number="12"]');
    expect(chip?.getAttribute("data-status")).toBe("in_progress");
    expect(chip?.querySelector(".ticket-chip-title")?.textContent).toBe("Fix login redirect");
    expect(screen.getAllByText("Fix login redirect").length).toBeGreaterThan(0);
    expect(container.querySelector('[data-ticket][data-project-key="OPS"]')?.classList.contains("is-missing")).toBe(true);
  });

  it("renders labels, related tickets, attachments and backlinks", () => {
    renderView();
    expect(screen.getByRole("link", { name: "onboarding" }).getAttribute("href")).toBe("/w/acme/wiki/ENG/labels?label=onboarding");
    expect(screen.getByRole("link", { name: "handbook" }).getAttribute("href")).toBe("/w/acme/wiki/ENG/labels?label=handbook");
    expect(screen.getByRole("button", { name: /ENG-12/ })).toBeTruthy();
    expect(screen.getByText("diagram.png")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Release checklist/ }).getAttribute("href")).toBe("/w/acme/wiki/OPS/p-9");
  });

  it("toggles a whole-page reaction and surfaces reaction errors", async () => {
    renderView();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /React 👍, 2/ }));
    });
    expect(m.toggleReaction).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1", emoji: "👍" });
    const updated = screen.getByRole("button", { name: /React 👍, 3/ });
    expect(updated.getAttribute("aria-pressed")).toBe("true");

    m.toggleReaction.mockResolvedValueOnce(fail("Reactions disabled"));
    await act(async () => {
      fireEvent.click(updated);
    });
    expect(m.toastError).toHaveBeenCalledWith("Reactions disabled");
    expect(screen.getByRole("button", { name: /React 👍, 3/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("links a picked ticket and reports a link failure", async () => {
    renderView();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pick ENG-13" }));
    });
    expect(m.linkTicket).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      spaceKey: "ENG",
      pageId: "p-1",
      ticketKey: "ENG-13",
    });
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.ticketLinked.replace("{key}", "ENG-13"));
    expect(m.refresh).toHaveBeenCalledTimes(1);

    m.linkTicket.mockResolvedValueOnce(fail("Ticket inaccessible"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Pick ENG-13" }));
    });
    expect(m.toastError).toHaveBeenCalledWith("Ticket inaccessible");
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it("navigates to a related ticket chip and switches the reading width", () => {
    renderView();
    fireEvent.click(screen.getByRole("button", { name: /ENG-12/ }));
    expect(m.push).toHaveBeenCalledWith("/w/acme/tickets/ENG-12");

    const frame = document.querySelector('[data-slot="wiki-page-frame"]') as HTMLElement;
    expect(frame.className).toContain("max-w-[984px]");
    fireEvent.click(screen.getByRole("button", { name: "Toggle reading width" }));
    expect(screen.getByRole("button", { name: "Toggle reading width" }).getAttribute("aria-pressed")).toBe("true");
    expect(frame.className).toContain("max-w-none");
  });

  it("opens the lightbox for a content image attachment, but not for a linked image", () => {
    const src = `/api/attachments/${ATTACHMENT_ID}/download`;
    const html = `<p><img src="${src}" alt="Architecture"></p><p><a href="/docs"><img src="${src}" alt="Linked diagram"></a></p>`;
    renderView({ initialHtml: html });
    fireEvent.click(screen.getByRole("img", { name: "Linked diagram" }));
    expect(screen.queryByRole("dialog", { name: "Image preview" })).toBeNull();

    fireEvent.click(screen.getByRole("img", { name: "Architecture" }));
    const lightbox = screen.getByRole("dialog", { name: "Image preview" });
    expect(within(lightbox).getByText("diagram.png")).toBeTruthy();
    fireEvent.click(within(lightbox).getByRole("button", { name: "Close preview" }));
    expect(screen.queryByRole("dialog", { name: "Image preview" })).toBeNull();
  });

  it("reveals a folded closed thread when its inline anchor is clicked", () => {
    renderView({
      commentsClosedAnchors: [{ id: "closed-1", anchor: { from: 0, to: 7, quote: "Welcome" }, resolved: true }],
    });
    const mark = screen.getByRole("button", { name: en.wikiPage.openAnchorComment });
    fireEvent.click(mark);
    expect(document.querySelector('[data-slot="comments-slot"]')?.getAttribute("data-reveal")).toBe("closed-1");
  });
});

describe("verification and empty states", () => {
  it("shows the verification badge with owner and checked date for a verified page", () => {
    renderView({ verificationState: "verified", verifiedDateLabel: "Dec 20, 2026" });
    expect(screen.getByText(en.sharedUi.verification.verified)).toBeTruthy();
    expect(screen.getByText("Owner: Ana Cruz · Checked Dec 20, 2026")).toBeTruthy();
  });

  it("shows review-due and stale badges, and no badge when unverified", () => {
    renderView({ verificationState: "review-due" });
    expect(screen.getByText(en.sharedUi.verification.reviewDue)).toBeTruthy();
    cleanup();

    renderView({ verificationState: "stale" });
    expect(screen.getByText(en.sharedUi.verification.stale)).toBeTruthy();
    cleanup();

    renderView({ verificationState: "unverified" });
    expect(screen.queryByText(en.sharedUi.verification.unverified)).toBeNull();
  });

  it("explains an unpublished empty page with no empty detail sections", () => {
    const { container } = renderView({
      initialHtml: undefined,
      version: 0,
      breadcrumb: [{ label: "Acme", href: "/w/acme" }, { label: "Onboarding handbook" }],
      labels: [],
      relatedTickets: [],
      attachments: [],
      backlinks: [],
      comments: [],
      commentsPinned: null,
      reactions: [],
      canEdit: false,
      canManage: false,
    });

    expect(screen.getByText(en.wikiPage.noContent)).toBeTruthy();
    expect(screen.getByText(en.wikiPage.noContentPublished)).toBeTruthy();
    expect(container.querySelector("time")).toBeNull();
    expect(screen.queryByText("v3")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Breadcrumb" })).toBeNull();
    expect(screen.queryByText(en.wiki.onThisPage)).toBeNull();
    expect(screen.queryByText(en.wikiPage.labels)).toBeNull();
    expect(screen.queryByText(en.wikiPage.relatedTickets)).toBeNull();
    expect(screen.queryByText(en.wikiPage.linkedFrom)).toBeNull();
    expect(screen.getByText(en.wikiPage.noComments)).toBeTruthy();
  });
});

describe("read-only, edit and archived views", () => {
  it("offers label removal, ticket search and attachment adding only to editors", () => {
    renderView();
    expect(screen.getByRole("button", { name: en.wikiPage.removeLabel.replace("{label}", "onboarding") })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pick ENG-13" })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.wikiPage.addAttachment })).toBeTruthy();

    cleanup();
    renderView({ canEdit: false, canManage: false });
    expect(screen.queryByRole("button", { name: en.wikiPage.removeLabel.replace("{label}", "onboarding") })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pick ENG-13" })).toBeNull();
    expect(screen.queryByRole("button", { name: en.wikiPage.addAttachment })).toBeNull();
    expect(screen.getByRole("link", { name: "onboarding" })).toBeTruthy();
    expect(document.querySelector('[data-slot="attachments-stub"]')?.getAttribute("data-can-moderate")).toBe("false");
    expect(document.querySelector('[data-slot="comments-slot"]')?.getAttribute("data-can-manage")).toBe("false");
  });

  it("keeps an archived page read-only and restores it after confirmation", async () => {
    renderView({ archived: true });
    expect(screen.getByText(en.wikiPage.archivedTitle)).toBeTruthy();
    expect(screen.getByText(en.wikiPage.archivedBody)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.wikiPage.removeLabel.replace("{label}", "onboarding") })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pick ENG-13" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.restorePage }));
    await waitFor(() => expect(m.restorePage).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1" }));
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.pageRestored);
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it("toasts a restore failure and hides the restore button from a read-only viewer", async () => {
    m.restorePage.mockResolvedValueOnce(fail("Restore blocked"));
    renderView({ archived: true });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.restorePage }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("Restore blocked"));
    expect(m.toastSuccess).not.toHaveBeenCalled();

    cleanup();
    renderView({ archived: true, canEdit: false });
    expect(screen.getByText(en.wikiPage.archivedTitle)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.wikiPage.restorePage })).toBeNull();
  });
});

describe("Japanese localization and long text", () => {
  it("renders a long Japanese title, content, badge and detail labels in Japanese", () => {
    const longTitle = "新人向けエンジニアリングハンドブック".repeat(6);
    const longBody = "日本語の本文と手順を詳細に説明します。".repeat(20);
    renderView(
      {
        title: longTitle,
        initialHtml: `<h2>${"長い見出し".repeat(6)}</h2><p>${longBody}</p>`,
        verificationState: "verified",
        ownerName: "田中 花子",
        verifiedDateLabel: "2026年12月20日",
        archived: true,
        canEdit: false,
        canManage: false,
        comments: [],
        commentsPinned: null,
      },
      "ja",
    );

    expect(screen.getByRole("heading", { level: 1, name: longTitle }).textContent).toBe(longTitle);
    expect(screen.getByText(longBody)).toBeTruthy();
    expect(screen.getByText(ja.wikiPage.archivedTitle)).toBeTruthy();
    expect(screen.getByText(ja.wikiPage.archivedBody)).toBeTruthy();
    expect(screen.getByText(ja.sharedUi.verification.verified)).toBeTruthy();
    expect(screen.getByText(`オーナー: 田中 花子 · 2026年12月20日に確認`)).toBeTruthy();
    expect(screen.getByText(ja.wikiPage.labels)).toBeTruthy();
    expect(screen.getByText(ja.wikiPage.relatedTickets)).toBeTruthy();
    expect(screen.getByText(ja.wikiPage.linkedFrom)).toBeTruthy();
    expect(screen.getByText(ja.tickets.attachments)).toBeTruthy();
    expect(screen.getByText(ja.wikiPage.noComments)).toBeTruthy();
  });

  it("localizes the empty-content message", () => {
    renderView({ initialHtml: undefined, version: 0, comments: [], commentsPinned: null }, "ja");
    expect(screen.getByText(ja.wikiPage.noContent)).toBeTruthy();
    expect(screen.getByText(ja.wikiPage.noComments)).toBeTruthy();
  });
});
