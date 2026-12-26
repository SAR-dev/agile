"use client";

import * as React from "react";
import { parseTicketKey } from "@/lib/utils";

/**
 * Instant selected-ticket state for the board, tickets list and backlog.
 *
 * The selection lives in local state (the sheet opens/closes immediately,
 * no server round trip) and is mirrored to `?selected=KEY` through the
 * native history API, which Next.js integrates with the router — so
 * `useSearchParams` stays in sync without re-rendering the page on the
 * server. Opening pushes a history entry (Back closes the sheet, Forward
 * reopens it). Closing a sheet that this hook opened steps back over that
 * entry instead of pushing another, so Back after closing leaves the page
 * rather than reopening the sheet; a sheet that was deep-linked or reopened
 * with Forward has no entry of ours to pop and just drops the param in place.
 * Filter/view changes keep using `router.replace` and must preserve the
 * param themselves. The sheet itself re-fetches and
 * authorizes the ticket, so the URL param is never trusted beyond format.
 */
export function useSelectedTicket(initialKey: string | null) {
  const [selected, setSelected] = React.useState<string | null>(initialKey);
  const openerRef = React.useRef<HTMLElement | null>(null);
  const previousRef = React.useRef<string | null>(initialKey);
  // True while the current history entry is one `openTicket` pushed.
  const pushedRef = React.useRef(false);

  React.useEffect(() => {
    const onPop = () => {
      pushedRef.current = false;
      const value = new URLSearchParams(window.location.search).get("selected");
      setSelected(value && parseTicketKey(value) ? value : null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Restore focus to the opener once the sheet has closed (covers Safari,
  // where clicking a link/button does not focus it first). Radix restores
  // focus itself when the dialog unmounts, which can land after our first
  // attempt, so retry until the opener actually holds focus.
  React.useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = selected;
    if (previous && !selected) {
      const stored = openerRef.current;
      openerRef.current = null;
      // The stored opener may be gone (re-render) or never focusable (a table
      // row), and Forward-reopened sheets have no stored opener at all. Fall
      // back to the ticket's own link, which every list/board renders.
      const resolve = (): HTMLElement | null => {
        if (
          stored &&
          document.contains(stored) &&
          (stored.tabIndex >= 0 || stored instanceof HTMLAnchorElement || stored instanceof HTMLButtonElement)
        ) {
          return stored;
        }
        return document.querySelector<HTMLElement>(`a[href$="/tickets/${previous}"]`);
      };
      const opener = resolve();
      if (opener) {
        const delays = [250, 450, 700];
        const timers = delays.map((delay) =>
          setTimeout(() => {
            const target = resolve();
            if (target && document.activeElement !== target) target.focus({ preventScroll: true });
          }, delay),
        );
        return () => timers.forEach(clearTimeout);
      }
    }
  }, [selected]);

  const openTicket = React.useCallback((key: string, opener?: HTMLElement | null) => {
    openerRef.current = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setSelected(key);
    const url = new URL(window.location.href);
    url.searchParams.set("selected", key);
    // Switching tickets inside an open sheet reuses our entry: stacking one
    // per ticket would make Back bounce through every ticket just viewed.
    if (pushedRef.current) {
      window.history.replaceState(null, "", url);
    } else {
      window.history.pushState(null, "", url);
      pushedRef.current = true;
    }
  }, []);

  const closeTicket = React.useCallback(() => {
    setSelected(null);
    if (pushedRef.current) {
      // The popstate this triggers re-reads the URL and agrees with the state above.
      pushedRef.current = false;
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("selected");
    window.history.replaceState(null, "", url);
  }, []);

  return { selected, openTicket, closeTicket };
}
