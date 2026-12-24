"use client";

import * as React from "react";
import { searchLinkableTicketsAction } from "@/app/actions/tickets";
import type { LinkableTicket } from "@/lib/tickets/types";

type Options = {
  /** Needed when no `search` is given: the shared server action is scoped to it. */
  workspaceId?: string;
  /** Replace the server action (a host with its own search endpoint). */
  search?: (query: string) => Promise<LinkableTicket[]>;
  /** Local source when neither `search` nor `workspaceId` is given (showcase/demo). */
  items?: LinkableTicket[];
  /** `false` holds the search back (folded section, closed dialog): no request, no states. */
  enabled?: boolean;
  debounceMs?: number;
  /** Error text when the search throws without a message. */
  fallbackError: string;
};

/**
 * One debounced ticket search for the link form, the wiki picker and anywhere
 * else that needs it. In-flight answers are dropped when the query changes or
 * the host unmounts, and the retry nonce re-runs the same query.
 */
export function useTicketSearch({ workspaceId, search, items = [], enabled = true, debounceMs = 200, fallbackError }: Options) {
  const [query, setQuery] = React.useState("");
  const [remote, setRemote] = React.useState<LinkableTicket[]>([]);
  // The first search starts right after mount (when enabled): begin loading so nothing flashes first.
  const [loading, setLoading] = React.useState(enabled && Boolean(search || workspaceId));
  // "No results" is only true once a search has actually come back.
  const [settled, setSettled] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const searchRef = React.useRef(search);
  searchRef.current = search;
  const remoteEnabled = enabled && Boolean(search || workspaceId);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `search` is read through a ref; retryNonce is an intentional re-run trigger
  React.useEffect(() => {
    if (!remoteEnabled) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(
      () => {
        const run = searchRef.current
          ? searchRef.current(query)
          : searchLinkableTicketsAction({ workspaceId: workspaceId ?? "", query }).then((result) => {
              if (!result.ok) throw new Error(result.error.message);
              return result.data;
            });
        void run
          .then((found) => {
            if (!cancelled) setRemote(found);
          })
          .catch((reason: unknown) => {
            if (cancelled) return;
            setRemote([]);
            setError(reason instanceof Error && reason.message ? reason.message : fallbackError);
          })
          .finally(() => {
            if (cancelled) return;
            setLoading(false);
            setSettled(true);
          });
      },
      query ? debounceMs : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      // Unmounted or disabled mid-request: do not leave a spinner behind for the next open.
      setLoading(false);
    };
  }, [remoteEnabled, query, workspaceId, retryNonce, debounceMs, fallbackError]);

  // No server behind the search (showcase): filter the given rows instead.
  const local = React.useMemo(() => {
    if (remoteEnabled) return null;
    const term = query.trim().toLowerCase();
    return items.filter(
      (ticket) =>
        !term || ticket.title.toLowerCase().includes(term) || `${ticket.projectKey}-${ticket.number}`.toLowerCase().includes(term),
    );
  }, [remoteEnabled, items, query]);

  return {
    query,
    setQuery,
    results: local ?? remote,
    loading: remoteEnabled ? loading : false,
    settled: enabled ? (remoteEnabled ? settled : true) : false,
    error,
    retry: React.useCallback(() => setRetryNonce((nonce) => nonce + 1), []),
  };
}
