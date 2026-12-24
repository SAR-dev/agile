"use client";

import type { LinkableTicket } from "@/lib/tickets/types";
import { TicketSearch } from "./ticket-search/ticket-search";

type InlineTicketSearchProps = {
  workspaceId: string;
  onPick: (ticket: LinkableTicket) => void;
  /** Hides results that cannot be picked, for example tickets the page already links. */
  exclude?: (ticket: LinkableTicket) => boolean;
  autoFocus?: boolean;
  /**
   * `false` holds the search back (no request, no loading or empty message), for a form that sits folded in the
   * page and may never be opened. It searches as soon as this turns true, and again each time it turns true.
   */
  enabled?: boolean;
  /** Height cap for the result list; omit to grow in place. */
  maxHeightClassName?: string;
  className?: string;
  collapseResults?: boolean;
};

/**
 * Back-compat name for the shared ticket search used by the wiki ticket picker
 * and the inline related-ticket form. New hosts should use `TicketSearch`.
 */
export function InlineTicketSearch({
  workspaceId,
  onPick,
  exclude,
  autoFocus,
  enabled,
  maxHeightClassName,
  className,
  collapseResults,
}: InlineTicketSearchProps) {
  return (
    <TicketSearch
      workspaceId={workspaceId}
      onPick={onPick}
      exclude={exclude}
      autoFocus={autoFocus}
      enabled={enabled}
      maxHeightClassName={maxHeightClassName}
      className={className}
      collapseResults={collapseResults}
    />
  );
}
