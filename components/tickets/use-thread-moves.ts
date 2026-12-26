"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { pinCommentAction, resolveCommentAction } from "@/app/actions/comments";
import { newestFirst, type useClosedThreads } from "@/components/comments/use-closed-threads";
import type { CommentData } from "@/lib/comments/types";
import { useTicketRefresh } from "./ticket-refresh";

export const unpinned = (thread: CommentData): CommentData => ({ ...thread, pinnedAt: null, pinnedBy: null });

/**
 * Closing, reopening, pinning and unpinning: each moves a thread between the
 * pinned block, the open list and the closed list, then puts focus where it went.
 */
export function useThreadMoves({
  workspaceId,
  ticketKey,
  roots,
  setRoots,
  pinned,
  setPinned,
  closed,
  setClosedCount,
}: {
  workspaceId: string;
  ticketKey: string;
  roots: CommentData[];
  setRoots: React.Dispatch<React.SetStateAction<CommentData[]>>;
  pinned: CommentData | null;
  setPinned: React.Dispatch<React.SetStateAction<CommentData | null>>;
  closed: ReturnType<typeof useClosedThreads<CommentData>>;
  setClosedCount: React.Dispatch<React.SetStateAction<number>>;
}) {
  const t = useTranslations("tickets");
  const terr = useTranslations("errors");
  const refresh = useTicketRefresh();
  /** The thread being closed, reopened, pinned or unpinned; one move at a time. */
  const [movingId, setMovingId] = React.useState<string | null>(null);
  const toggleRef = React.useRef<HTMLButtonElement>(null);
  /** Where keyboard focus goes once a thread has moved. */
  const pendingFocusRef = React.useRef<{ to: "summary" } | { to: "thread"; id: string } | null>(null);
  React.useEffect(() => {
    const pending = pendingFocusRef.current;
    if (!pending) return;
    const element = pending.to === "summary" ? toggleRef.current : document.getElementById(`comment-${pending.id}`);
    if (!element) return;
    if (pending.to === "thread") element.tabIndex = -1;
    element.focus();
    pendingFocusRef.current = null;
  });

  /** Move a reopened thread back among the open ones. */
  const moveToOpen = (thread: CommentData) => {
    closed.remove(thread.id);
    setClosedCount((count) => Math.max(count - 1, 0));
    setRoots((current) =>
      newestFirst([{ ...thread, resolvedAt: null, resolvedBy: null }, ...current.filter((root) => root.id !== thread.id)]),
    );
    pendingFocusRef.current = { to: "thread", id: thread.id };
  };

  const setResolved = async (rootId: string, resolved: boolean) => {
    if (movingId) return;
    const thread = resolved
      ? pinned?.id === rootId
        ? pinned
        : roots.find((root) => root.id === rootId)
      : closed.roots.find((root) => root.id === rootId);
    if (!thread) return;
    setMovingId(rootId);
    try {
      const result = await resolveCommentAction({ workspaceId, key: ticketKey, commentId: rootId, resolved });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      if (resolved) {
        // Closing also unpins.
        setPinned((current) => (current?.id === rootId ? null : current));
        setRoots((current) => current.filter((root) => root.id !== rootId));
        setClosedCount((count) => count + 1);
        closed.add({ ...unpinned(thread), resolvedAt: result.data.resolvedAt, resolvedBy: result.data.resolvedBy });
        pendingFocusRef.current = { to: "summary" };
      } else {
        moveToOpen(thread);
      }
      toast.success(t(resolved ? "threadClosed" : "threadReopened"));
      // The activity list records who closed or reopened it.
      refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setMovingId(null);
    }
  };

  const setPin = async (rootId: string, pin: boolean) => {
    if (movingId) return;
    const thread = pin ? roots.find((root) => root.id === rootId) : pinned;
    if (thread?.id !== rootId) return;
    setMovingId(rootId);
    try {
      const result = await pinCommentAction({ workspaceId, key: ticketKey, commentId: rootId, pinned: pin });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      // There is one pin, so whatever held it goes back into the list.
      const released = pin ? pinned : thread;
      setRoots((current) => {
        const rest = current.filter((root) => root.id !== rootId && root.id !== released?.id);
        return newestFirst(released ? [...rest, unpinned(released)] : rest);
      });
      setPinned(pin ? { ...thread, pinnedAt: result.data.pinnedAt, pinnedBy: result.data.pinnedBy } : null);
      pendingFocusRef.current = { to: "thread", id: rootId };
      toast.success(t(pin ? "threadPinned" : "threadUnpinned"));
      refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setMovingId(null);
    }
  };

  return { movingId, toggleRef, moveToOpen, setResolved, setPin, refresh };
}
