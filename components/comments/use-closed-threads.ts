"use client";

import * as React from "react";
import { toast } from "sonner";

type Thread = { id: string; createdAt: string; replies?: { id: string }[] };
type FetchResult<T> = { ok: true; data: { roots: T[]; nextCursor: string | null } } | { ok: false; error: { message: string } };

export function newestFirst<T extends { id: string; createdAt: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

const holds = (thread: Thread, commentId: string) =>
  thread.id === commentId || Boolean(thread.replies?.some((reply) => reply.id === commentId));

/**
 * The closed threads of one discussion: nothing is read until the disclosure
 * opens. When the server data behind the page changes (`revision`), what was
 * loaded is read again, so the list follows closes and reopens made elsewhere.
 */
export function useClosedThreads<T extends Thread>({
  fetchPage,
  revision,
  merge,
  onLoaded,
  unexpectedMessage,
}: {
  fetchPage: (args: { cursor?: string; commentId?: string }) => Promise<FetchResult<T>>;
  revision: unknown;
  /** Combines a loaded copy with a fresh one (keeps replies already paged in). */
  merge?: (local: T, server: T) => T;
  onLoaded?: (roots: T[]) => void;
  unexpectedMessage: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [roots, setRoots] = React.useState<T[]>([]);
  const [cursor, setCursor] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  // Mutable mirrors, so the async loads never read a stale render.
  const rootsRef = React.useRef(roots);
  rootsRef.current = roots;
  const openRef = React.useRef(open);
  openRef.current = open;
  const loadedRef = React.useRef(false);
  const generationRef = React.useRef(0);
  /** Threads that left the list while a request was in flight. */
  const removedRef = React.useRef(new Set<string>());
  const latest = React.useRef({ fetchPage, merge, onLoaded, unexpectedMessage });
  latest.current = { fetchPage, merge, onLoaded, unexpectedMessage };

  /**
   * `replace` reads from the top until it holds as many threads as before;
   * otherwise one page is added. `commentId` makes sure its thread is included.
   */
  const load = React.useCallback(async (opts: { replace?: boolean; cursor?: string; commentId?: string }) => {
    generationRef.current += 1;
    const generation = generationRef.current;
    removedRef.current.clear();
    setLoading(true);
    try {
      const wanted = opts.replace ? rootsRef.current.length : 0;
      const found: T[] = [];
      let next: string | null = opts.cursor ?? null;
      do {
        const result = await latest.current.fetchPage({
          ...(next ? { cursor: next } : {}),
          ...(opts.commentId ? { commentId: opts.commentId } : {}),
        });
        if (generation !== generationRef.current) return;
        if (!result.ok) {
          toast.error(result.error.message);
          if (!loadedRef.current) setOpen(false);
          return;
        }
        found.push(...result.data.roots);
        next = result.data.nextCursor;
      } while (next && found.length < wanted);
      const incoming = found.filter((root) => !removedRef.current.has(root.id));
      loadedRef.current = true;
      setCursor(next);
      setRoots((current) => {
        const byId = new Map((opts.replace ? [] : current).map((root) => [root.id, root]));
        for (const root of incoming) {
          const local = current.find((item) => item.id === root.id);
          byId.set(root.id, local && latest.current.merge ? latest.current.merge(local, root) : root);
        }
        return newestFirst([...byId.values()]);
      });
      latest.current.onLoaded?.(incoming);
    } catch {
      if (generation !== generationRef.current) return;
      toast.error(latest.current.unexpectedMessage);
      if (!loadedRef.current) setOpen(false);
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  }, []);

  const toggle = () => {
    const next = !openRef.current;
    setOpen(next);
    if (next && !loadedRef.current) void load({});
  };

  /** Open the disclosure and make sure the thread holding `commentId` is in it. */
  const reveal = React.useCallback(
    (commentId: string) => {
      setOpen(true);
      if (!rootsRef.current.some((root) => holds(root, commentId))) void load({ commentId });
    },
    [load],
  );

  const revisionRef = React.useRef(revision);
  React.useEffect(() => {
    if (revisionRef.current === revision) return;
    revisionRef.current = revision;
    if (openRef.current) void load({ replace: true });
    else {
      // Folded: forget what we had and read it fresh next time.
      generationRef.current += 1;
      loadedRef.current = false;
      setRoots([]);
      setCursor(null);
      setLoading(false);
    }
  }, [revision, load]);

  /** A thread that was just closed here. Only needed once the list has been read. */
  const add = React.useCallback((thread: T) => {
    removedRef.current.delete(thread.id);
    if (loadedRef.current) setRoots((current) => newestFirst([thread, ...current.filter((root) => root.id !== thread.id)]));
  }, []);

  /** A thread that was just reopened here. */
  const remove = React.useCallback((id: string) => {
    removedRef.current.add(id);
    setRoots((current) => current.filter((root) => root.id !== id));
  }, []);

  return {
    open,
    roots,
    setRoots,
    loading,
    hasMore: cursor !== null,
    loadMore: () => {
      if (cursor && !loading) void load({ cursor });
    },
    toggle,
    reveal,
    add,
    remove,
  };
}
