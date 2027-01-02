"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getTicketViewAction, updateTicketAction } from "@/app/actions/tickets";
import type { RequiredValues } from "@/components/tickets/required-fields-dialog";
import { setLeaveGuard } from "@/lib/navigation/leave-guard";
import { appendParagraphs } from "@/lib/tickets/description";
import { moveCard, type PendingMove, type PendingMoves } from "@/lib/tickets/pending-moves";
import { missingTransitionFields } from "@/lib/workspaces/transition-rules";

/** What one held move writes; the board sends a status, the backlog a sprint. */
export type MovePatch = { status?: string; sprintId?: string | null; rank?: string };

export type SavedMove = { id: string; status: string; rank: string | null; updatedAt: string };

type Card = { id: string; status: string; rank: string | null; updatedAt: string };

type Options = {
  workspaceId: string;
  toPatch: (move: PendingMove) => MovePatch;
  onSaved: (saved: SavedMove) => void;
  messages: { conflict: string; unexpected: string; subtasksOpen?: string };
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

  const settle = (entry: PendingMove, error?: string, missing?: PendingMove["missing"]) =>
    setMoves((current) => {
      const next = new Map(current);
      if (error) next.set(entry.id, { ...entry, error, missing });
      else next.delete(entry.id);
      return next;
    });

  /** Writes one held move, with any values asked for after a refusal. */
  const save = async (entry: PendingMove, values?: RequiredValues): Promise<boolean> => {
    try {
      let extra: Record<string, unknown> = { ...values };
      if (values?.description) {
        // The board does not load descriptions; keep whatever non-text content is there.
        const view = await getTicketViewAction({ workspaceId, key: entry.key });
        if (!view.ok) {
          settle(entry, view.error.message, entry.missing);
          return false;
        }
        extra = { ...extra, descriptionJson: appendParagraphs(view.data.ticket.descriptionJson, values.description) };
      }
      const result = await updateTicketAction({
        workspaceId,
        key: entry.key,
        ...toPatch(entry),
        ...extra,
        expectedUpdatedAt: entry.updatedAt,
      });
      if (!result.ok) {
        const missing = missingTransitionFields(result.error.fields);
        settle(
          entry,
          result.error.code === "conflict"
            ? messages.conflict
            : result.error.fields?.status === "transition_subtasks_open"
              ? (messages.subtasksOpen ?? result.error.message)
              : result.error.message,
          missing.length > 0 ? missing : undefined,
        );
        return false;
      }
      onSaved({ id: entry.id, ...entry.to, updatedAt: result.data.updatedAt });
      settle(entry);
      return true;
    } catch {
      settle(entry, messages.unexpected);
      return false;
    }
  };

  const run = async (entries: PendingMove[], values?: RequiredValues) => {
    if (submittingRef.current) return { saved: 0, failed: 0 };
    submittingRef.current = true;
    setSubmitting(true);
    let saved = 0;
    let failed = 0;
    try {
      for (const entry of entries) {
        if (await save(entry, values)) saved += 1;
        else failed += 1;
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      // Failed saves do not revalidate, so fetch what others changed.
      if (failed > 0) router.refresh();
    }
    return { saved, failed };
  };

  /** Saves one card at a time. Failed cards stay pending with the reason. */
  const submit = () => run([...moves.values()]);

  /** Retries one refused card together with the values it was missing. */
  const resolve = (id: string, values: RequiredValues) => {
    const entry = moves.get(id);
    return entry ? run([entry], values) : Promise.resolve({ saved: 0, failed: 0 });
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
    resolve,
    leaving: leave !== null,
    stay: () => setLeave(null),
    confirmLeave: () => {
      setLeave(null);
      leave?.proceed();
    },
  };
}
