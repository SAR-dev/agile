"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Kbd } from "@/components/ui/kbd";
import type { LinkableTicket } from "@/lib/tickets/types";
import { cn } from "@/lib/utils";
import { TicketSearchInput } from "./ticket-search-input";
import { TicketSearchResults } from "./ticket-search-results";
import { useTicketSearch } from "./use-ticket-search";

type TicketSearchProps = {
  workspaceId?: string;
  search?: (query: string) => Promise<LinkableTicket[]>;
  items?: LinkableTicket[];
  enabled?: boolean;
  exclude?: (ticket: LinkableTicket) => boolean;
  onPick: (ticket: LinkableTicket) => void;
  onEscape?: () => void;
  selectedId?: string | null;
  /** A chosen ticket kept at the top even when the current search no longer returns it. */
  pin?: LinkableTicket | null;
  /** Accessible name and default placeholder for the field (defaults to the editor search text). */
  inputLabel?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  /** Rendered between the input and the result list (the link form's relation picker). */
  beforeResults?: React.ReactNode;
  /** Show the results only while the search is in use; a picked ticket stays visible. */
  collapseResults?: boolean;
  maxHeightClassName?: string;
  className?: string;
};

/**
 * The one ticket search, ready to use: input, combobox keyboard model
 * (`↑`/`↓` move, `Enter` picks, `Esc` escapes) and the shared result list.
 * Hosts add what surrounds it - a relation picker, a footer, a dialog.
 */
export function TicketSearch({
  workspaceId,
  search,
  items,
  enabled = true,
  exclude,
  onPick,
  onEscape,
  selectedId,
  pin,
  inputLabel,
  autoFocus,
  disabled,
  beforeResults,
  collapseResults = false,
  maxHeightClassName,
  className,
}: TicketSearchProps) {
  const te = useTranslations("editor");
  const listId = React.useId();
  const { query, setQuery, results, loading, settled, error, retry } = useTicketSearch({
    workspaceId,
    search,
    items,
    enabled,
    fallbackError: te("ticketSearchFailed"),
  });
  const filtered = exclude ? results.filter((ticket) => !exclude(ticket)) : results;
  // A selected ticket stays reachable (and visibly selected) even when the query no longer matches it.
  const [focused, setFocused] = React.useState(false);
  const open = !collapseResults || focused || query.trim() !== "";
  const matches = pin && !filtered.some((ticket) => ticket.id === pin.id) ? [pin, ...filtered] : filtered;
  const visible = open ? matches : pin ? [pin] : [];
  const pick = (ticket: LinkableTicket) => {
    onPick(ticket);
    if (!collapseResults) return;
    setQuery("");
    setFocused(false);
  };
  const [activeIndex, setActiveIndex] = React.useState(0);

  // A new query starts at the top of its results. Picking an ticket (which pins it) must not throw the cursor back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only when the query changes
  React.useEffect(() => setActiveIndex(0), [query]);

  // Results can shrink under a cursor that was further down: clamp rather than point at nothing.
  const current = Math.min(activeIndex, Math.max(visible.length - 1, 0));
  const active = visible[current];
  const optionId = (ticket: LinkableTicket) => `${listId}-${ticket.id}`;

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (visible.length === 0) return;
      event.preventDefault();
      setActiveIndex(event.key === "ArrowDown" ? Math.min(current + 1, visible.length - 1) : Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      // Only when the caret has nowhere to go, so editing the text still works.
      const input = event.currentTarget;
      const atEdge = event.key === "Home" ? input.selectionStart === 0 : input.selectionEnd === input.value.length;
      if (!atEdge || visible.length === 0) return;
      event.preventDefault();
      setActiveIndex(event.key === "Home" ? 0 : visible.length - 1);
      return;
    }
    if (event.key === "Enter" && active) {
      event.preventDefault();
      pick(active);
      return;
    }
    if (event.key === "Escape") onEscape?.();
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the wrapper only keeps focus in the field; the input is the control
    <div
      data-slot="ticket-search"
      className={cn("flex min-w-0 flex-col gap-2", className)}
      // Keeps focus in the field while a result is tapped, so the list does not fold before the click.
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
    >
      <TicketSearchInput
        autoFocus={autoFocus}
        disabled={disabled}
        loading={loading}
        label={inputLabel ?? te("ticketSearchPlaceholder")}
        value={query}
        onFocus={() => setFocused(true)}
        onClick={() => setFocused(true)}
        onChange={(event) => {
          setFocused(true);
          setQuery(event.target.value);
        }}
        onClear={() => setQuery("")}
        onKeyDown={onKeyDown}
        role="combobox"
        aria-expanded={visible.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active ? optionId(active) : undefined}
      />
      {beforeResults}
      {open || pin ? (
        <TicketSearchResults
          id={listId}
          query={query}
          results={visible}
          loading={loading}
          settled={settled}
          error={error}
          onRetry={retry}
          onPick={pick}
          activeIndex={current}
          onActiveIndexChange={setActiveIndex}
          selectedId={selectedId}
          disabled={disabled}
          maxHeightClassName={maxHeightClassName}
        />
      ) : null}
      {visible.length > 0 ? (
        <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground max-sm:hidden">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          {te("ticketSearchHintMove")}
          <Kbd>↵</Kbd>
          {te("ticketSearchHintPick")}
        </p>
      ) : null}
    </div>
  );
}
