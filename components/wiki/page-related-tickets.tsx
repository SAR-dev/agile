"use client";

import { useParams, useRouter } from "next/navigation";
import { SummaryList } from "@/components/disclosure/summary-list";
import { InlineTicketSearch } from "@/components/tickets/inline-ticket-search";
import { TicketChip } from "@/components/tickets/ticket-chip";
import type { LinkableTicket } from "@/lib/tickets/types";
import { formatTicketKey } from "@/lib/utils";
import type { RelatedTicket } from "@/lib/wiki/types";

/** Tickets linked to a page: compact chips, plus an inline search for editors. The section header owns the title. */
export function PageRelatedTickets({
  workspaceId,
  tickets,
  canAdd,
  adding,
  searchEnabled = true,
  onPick,
}: {
  workspaceId: string;
  tickets: RelatedTicket[];
  canAdd: boolean;
  /** A link request is in flight. */
  adding: boolean;
  /** `false` while the section is folded, so a page nobody adds to never runs a search. */
  searchEnabled?: boolean;
  onPick: (ticket: LinkableTicket) => void;
}) {
  const router = useRouter();
  const { ws } = useParams<{ ws: string }>();
  const linkedKeys = new Set(tickets.map((ticket) => ticket.key));
  return (
    <div className="flex flex-col gap-2">
      {tickets.length > 0 ? (
        <SummaryList
          items={tickets}
          getKey={(ticket) => ticket.key}
          variant="more"
          renderItems={(visible) => (
            <ul className="flex flex-wrap items-center gap-1.5">
              {visible.map((ticket) => (
                <li key={ticket.key} className="inline-flex max-w-full min-w-0">
                  <TicketChip
                    projectKey={ticket.key.slice(0, ticket.key.lastIndexOf("-"))}
                    number={Number(ticket.key.slice(ticket.key.lastIndexOf("-") + 1))}
                    title={ticket.title}
                    category={ticket.category}
                    statusName={ticket.statusName}
                    onClick={() => router.push(`/w/${ws}/tickets/${ticket.key}`)}
                  />
                </li>
              ))}
            </ul>
          )}
        />
      ) : null}
      {canAdd ? (
        // `inert` also blocks the keyboard, so a second pick cannot start while the first link request is in flight.
        <div aria-busy={adding || undefined} inert={adding || undefined} className={adding ? "opacity-60" : undefined}>
          <InlineTicketSearch
            workspaceId={workspaceId}
            enabled={searchEnabled}
            onPick={onPick}
            exclude={(candidate) => linkedKeys.has(formatTicketKey(candidate.projectKey, candidate.number))}
            maxHeightClassName="max-h-48"
            collapseResults
          />
        </div>
      ) : null}
    </div>
  );
}
