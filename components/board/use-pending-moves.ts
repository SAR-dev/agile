"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { updateTicketAction } from "@/app/actions/tickets";
import { setLeaveGuard } from "@/lib/navigation/leave-guard";
import { moveCard, type PendingMove, type PendingMoves } from "@/lib/tickets/pending-moves";

/** What one held move writes; the board sends a status, the backlog a sprint. */
export type MovePatch = { status?: string; sprintId?: string | null; rank?: string };

export type SavedMove = { id: string; status: string; rank: string | null; updatedAt: string };

type Card = { id: string; status: string; rank: string | null; updatedAt: string };

type Options = {
  workspaceId: string;
  toPatch: (move: PendingMove) => MovePatch;
  onSaved: (saved: SavedMove) => void;
  messages: { conflict: string; unexpected: string };
};

/** Holds drag moves until they are submitted, and guards against losing them. */
export function usePendingMoves({ workspaceId, toPatch, onSaved, messages }: Options) {
  const router = useRouter();
  const pathname = usePathname();
  const [moves, setMoves] = useState<PendingMoves>(new Map());
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [leave, setLeave] = useState<{ proceed: () => void } | null>(null);
  const dirty = moves.size > 0;

  const move = (cards: Card[], id: string, key: string, status: string, index: number) => {
    if (submittingRef.current) return;
    setMoves((current) => moveCard(cards, current, id, key, status, index));
  };

  const undo = (id: string) => {
    if (submittingRef.current) return;
    setMoves((current) => {
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  };

  const discard = () => {
    if (!submittingRef.current) setMoves(new Map());
  };

  /** Saves one card at a time. Failed cards stay pending with the reason. */
  const submit = async () => {
    if (submittingRef.current) return { saved: 0, failed: 0 };
    submittingRef.current = true;
    setSubmitting(true);
    let saved = 0;
    let failed = 0;
    const settle = (entry: PendingMove, error?: string) =>
      setMoves((current) => {
        const next = new Map(current);
        if (error) next.set(entry.id, { ...entry, error });
        else next.delete(entry.id);
        return next;
      });
    try {
      for (const entry of moves.values()) {
        try {
          const result = await updateTicketAction({
            workspaceId,
            key: entry.key,
            ...toPatch(entry),
            expectedUpdatedAt: entry.updatedAt,
          });
          if (result.ok) {
            saved += 1;
            onSaved({ id: entry.id, ...entry.to, updatedAt: result.data.updatedAt });
            settle(entry);
          } else {
            failed += 1;
            settle(entry, result.error.code === "conflict" ? messages.conflict : result.error.message);
          }
        } catch {
          failed += 1;
          settle(entry, messages.unexpected);
        }
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      // Failed saves do not revalidate, so fetch what others changed.
      if (failed > 0) router.refresh();
    }
    return { saved, failed };
  };

  useEffect(() => {
    if (!dirty) return;
    // Reload, tab close and full page loads.
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const leaves = (href: string) => new URL(href, window.location.href).pathname !== pathname;
    // In-app links. Capture on window so this runs before Next's <Link> handler.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      // Card and row titles are links too, but a plain click opens the side panel.
      if (!(link instanceof HTMLAnchorElement) || link.closest('[data-slot="ticket-card"], [data-slot="backlog-row-title"]')) return;
      if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      if (link.origin !== window.location.origin || !leaves(link.href)) return;
      event.preventDefault();
      event.stopPropagation();
      setLeave({ proceed: () => router.push(`${link.pathname}${link.search}${link.hash}`) });
    };
    const release = setLeaveGuard((href, proceed) => {
      if (!leaves(href)) return false;
      setLeave({ proceed });
      return true;
    });
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("click", onClick, true);
    return () => {
      release();
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("click", onClick, true);
    };
  }, [dirty, pathname, router]);

  return {
    moves,
    submitting,
    move,
    undo,
    discard,
    submit,
    leaving: leave !== null,
    stay: () => setLeave(null),
    confirmLeave: () => {
      setLeave(null);
      leave?.proceed();
    },
  };
}
