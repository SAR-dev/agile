"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addPageCommentAction, listClosedPageCommentsAction, listPageCommentsAction } from "@/app/actions/wiki-comments";
import { ClosedThreadsSummary } from "@/components/comments/closed-threads-summary";
import { CommentEmpty } from "@/components/comments/comment-empty";
import { PinnedComment } from "@/components/comments/pinned-comment";
import { newestFirst, useClosedThreads } from "@/components/comments/use-closed-threads";
import { useComposerShortcut } from "@/components/comments/use-composer-shortcut";
import type { MentionMember } from "@/components/tickets/mention-popover";
import { Button } from "@/components/ui/button";
import { WikiCommentComposer } from "@/components/wiki/page-comment-composer";
import { WikiPageCommentThread } from "@/components/wiki/page-comment-thread";
import type { EditorJson } from "@/lib/editor/validate-content";
import type { PageCommentPage, PageCommentView } from "@/lib/wiki/types";

export function WikiPageCommentsSection({
  comments,
  nextCursor,
  closedCount = 0,
  focus = null,
  pinned = null,
  reveal = null,
  workspaceId,
  spaceKey,
  pageId,
  currentUserId,
  canManage,
  members = [],
}: {
  comments: PageCommentView[];
  /** Cursor for the earlier root comments, when the first page was not the last. */
  nextCursor?: string | null;
  /** Closed root threads on the whole page. */
  closedCount?: number;
  /** Resolved `?comment=` target; a closed one opens the disclosure. */
  focus?: PageCommentPage["focus"];
  /** The pinned summary thread, which is not in `comments`. */
  pinned?: PageCommentView | null;
  /** Set by an inline marker whose thread is closed; a new object asks again. */
  reveal?: { id: string } | null;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  currentUserId: string;
  canManage: boolean;
  members?: MentionMember[];
}) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const ti = useTranslations("tickets");
  const terr = useTranslations("errors");
  // Roots newest-first, like ticket comments; replies stay oldest-first inside each thread.
  const [loaded, setRoots] = React.useState(() => newestFirst(comments));
  const [cursor, setCursor] = React.useState(nextCursor ?? null);
  const [loadingOlder, setLoadingOlder] = React.useState(false);
  useComposerShortcut("#comments");
  // A refresh goes back to the first page, so the cursor has to go back with it.
  React.useEffect(() => {
    setRoots(newestFirst(comments));
    setCursor(nextCursor ?? null);
  }, [comments, nextCursor]);

  // A refresh reads only the first page of open threads, so an old thread that
  // was just reopened or unpinned is fetched by id to stay on screen.
  const [keptIds, setKeptIds] = React.useState<ReadonlySet<string>>(new Set());
  const [kept, setKept] = React.useState<PageCommentView[]>([]);
  React.useEffect(() => {
    let stale = false;
    const missing = [...keptIds].filter((id) => !comments.some((comment) => comment.id === id));
    void Promise.all(
      missing.map(async (commentId) => {
        const result = await listPageCommentsAction({ workspaceId, spaceKey, pageId, commentId });
        return result.ok ? result.data.roots.find((comment) => comment.id === commentId) : undefined;
      }),
    )
      .then((found) => {
        if (!stale) setKept(found.filter((comment) => comment !== undefined));
      })
      .catch(() => {
        if (!stale) toast.error(terr("unexpected"));
      });
    return () => {
      stale = true;
    };
  }, [comments, keptIds, workspaceId, spaceKey, pageId, terr]);
  const pinnedId = pinned?.id;
  const roots = React.useMemo(() => {
    const seen = new Set(loaded.map((comment) => comment.id));
    // The pinned thread renders once, at the top, even if an older page still holds it.
    return newestFirst([...loaded, ...kept.filter((comment) => !seen.has(comment.id))].filter((comment) => comment.id !== pinnedId));
  }, [loaded, kept, pinnedId]);

  const closed = useClosedThreads<PageCommentView>({
    fetchPage: ({ cursor: from, commentId }) =>
      listClosedPageCommentsAction({
        workspaceId,
        spaceKey,
        pageId,
        ...(from ? { cursor: from } : {}),
        ...(commentId ? { commentId } : {}),
      }),
    // `router.refresh()` hands down a new `comments` array.
    revision: comments,
    unexpectedMessage: terr("unexpected"),
  });
  const revealClosed = closed.reveal;
  const closedFocusId = focus?.closed ? focus.commentId : null;
  React.useEffect(() => {
    if (closedFocusId) revealClosed(closedFocusId);
  }, [closedFocusId, revealClosed]);

  /** The thread a marker asked for, until it is on screen. */
  const wantedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!reveal) return;
    wantedRef.current = reveal.id;
    revealClosed(reveal.id);
  }, [reveal, revealClosed]);

  const toggleRef = React.useRef<HTMLButtonElement>(null);
  /** Where keyboard focus goes once a thread has moved between the two lists. */
  const pendingFocusRef = React.useRef<{ to: "summary" } | { to: "thread"; id: string; pinned?: boolean } | null>(null);
  React.useEffect(() => {
    const wanted = wantedRef.current;
    if (wanted && closed.open && closed.roots.some((comment) => comment.id === wanted)) {
      const element = document.getElementById(`comment-${wanted}`);
      if (element) {
        wantedRef.current = null;
        element.scrollIntoView({ block: "center" });
        element.tabIndex = -1;
        element.focus({ preventScroll: true });
      }
    }
    const pending = pendingFocusRef.current;
    if (!pending) return;
    // Wait until the thread is where it is going, or focus lands on the copy about to unmount.
    if (pending.to === "thread" && !(pending.pinned ? pinnedId === pending.id : roots.some((comment) => comment.id === pending.id))) return;
    const element = pending.to === "summary" ? toggleRef.current : document.getElementById(`comment-${pending.id}`);
    if (!element) return;
    if (pending.to === "thread") element.tabIndex = -1;
    element.focus();
    pendingFocusRef.current = null;
  });

  const resolvedChanged = (comment: PageCommentView, resolved: boolean) => {
    if (resolved) {
      setKeptIds((current) => new Set([...current].filter((id) => id !== comment.id)));
      setKept((current) => current.filter((item) => item.id !== comment.id));
      pendingFocusRef.current = { to: "summary" };
    } else {
      closed.remove(comment.id);
      setKeptIds((current) => new Set(current).add(comment.id));
      pendingFocusRef.current = { to: "thread", id: comment.id };
    }
  };

  /** Show a thread that is leaving the pinned block, even when page one does not hold it. */
  const keep = (thread: PageCommentView) => {
    setKeptIds((current) => new Set(current).add(thread.id));
    setKept((current) => [...current.filter((item) => item.id !== thread.id), { ...thread, pinnedAt: null, pinnedBy: null }]);
  };

  const pinnedChanged = (comment: PageCommentView, isPinned: boolean) => {
    if (isPinned) {
      setKeptIds((current) => new Set([...current].filter((id) => id !== comment.id)));
      setKept((current) => current.filter((item) => item.id !== comment.id));
      // There is one pin: the thread that held it goes back into the list.
      if (pinned && pinned.id !== comment.id) keep(pinned);
    } else {
      keep(comment);
    }
    pendingFocusRef.current = { to: "thread", id: comment.id, pinned: isPinned };
  };

  const loadOlder = async () => {
    if (!cursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const result = await listPageCommentsAction({ workspaceId, spaceKey, pageId, cursor });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setRoots((current) => {
        const seen = new Set(current.map((comment) => comment.id));
        return newestFirst([...current, ...result.data.roots.filter((comment) => !seen.has(comment.id))]);
      });
      setCursor(result.data.nextCursor);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setLoadingOlder(false);
    }
  };

  const post = async (bodyText: string, bodyJson: EditorJson, attachmentIds: string[]): Promise<string | null> => {
    const result = await addPageCommentAction({ workspaceId, spaceKey, pageId, bodyText, bodyJson, attachmentIds });
    if (!result.ok) return result.error?.fields?.body ?? result.error?.message ?? terr("internal");
    toast.success(ti("commentAdded"));
    router.refresh();
    return null;
  };

  const renderThread = (comment: PageCommentView) => (
    <WikiPageCommentThread
      key={comment.id}
      comment={comment}
      workspaceId={workspaceId}
      spaceKey={spaceKey}
      pageId={pageId}
      currentUserId={currentUserId}
      canManage={canManage}
      members={members}
      onResolvedChange={resolvedChanged}
      onPinnedChange={pinnedChanged}
    />
  );

  const shown = roots.length + (pinned ? 1 : 0);

  return (
    <section id="comments" className="flex flex-col gap-3">
      <h2 className="flex items-baseline gap-2 text-base font-semibold">
        {ti("comments")}
        {shown > 0 ? <span className="text-xs font-normal text-muted-foreground tabular-nums">{shown}</span> : null}
      </h2>
      <WikiCommentComposer
        resetOnSubmit
        canAttach
        pageId={pageId}
        workspaceId={workspaceId}
        members={members}
        placeholder={t("writeCommentPlaceholder")}
        ariaLabel={ti("writeCommentAria")}
        submitLabel={ti("comment")}
        onSubmit={post}
      />
      {shown === 0 && closedCount === 0 ? <CommentEmpty title={t("noComments")} /> : null}
      {pinned?.pinnedAt ? (
        <PinnedComment name={pinned.pinnedBy?.name} pinnedAt={pinned.pinnedAt}>
          {renderThread(pinned)}
        </PinnedComment>
      ) : null}
      {roots.length > 0 ? <div className="flex flex-col">{roots.map(renderThread)}</div> : null}
      {cursor ? (
        <div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loadingOlder}
            aria-busy={loadingOlder || undefined}
            onClick={() => void loadOlder()}
          >
            {ti("showOlderComments")}
          </Button>
        </div>
      ) : null}
      <ClosedThreadsSummary
        count={closedCount}
        open={closed.open}
        onToggle={closed.toggle}
        loading={closed.loading}
        hasMore={closed.hasMore}
        onLoadMore={closed.loadMore}
        toggleRef={toggleRef}
      >
        {closed.roots.filter((comment) => comment.id !== pinnedId).map(renderThread)}
      </ClosedThreadsSummary>
    </section>
  );
}
