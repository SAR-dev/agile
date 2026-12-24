"use client";

import * as React from "react";
import { searchLinkableTicketsAction } from "@/app/actions/tickets";
import { chipStatusFromCategory } from "./ticket-node-base";
import type { SearchTickets } from "./ticket-suggest";

/** The `#` chip search, scoped to one workspace and shared by every editor surface. */
export function useTicketChipSearch(workspaceId: string): SearchTickets {
  return React.useCallback(
    async (query: string) => {
      const result = await searchLinkableTicketsAction({ workspaceId, query });
      if (!result.ok) return [];
      return result.data.map((ticket) => ({
        projectKey: ticket.projectKey,
        number: ticket.number,
        title: ticket.title,
        status: chipStatusFromCategory(ticket.category),
      }));
    },
    [workspaceId],
  );
}
