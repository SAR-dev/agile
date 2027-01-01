import type { BulkFieldOption } from "@/components/tickets/bulk-selection-bar";
import type { StoredFilter } from "@/components/tickets/filter-bar";
import type { LabelOption, SprintOption, TicketPerson } from "@/components/tickets/pickers/types";
import type { TicketSort } from "@/lib/tickets/pagination";
import type { FilterSources } from "./ticket-filter-chips";
import type { TicketRow } from "./tickets-row";

/** What the server page hands the ticket list: identity, rows and every option list. */
export type TicketsContentProps = {
  workspaceId: string;
  projectId: string;
  projectKey: string;
  initialSavedFilters: StoredFilter[];
  statuses: { key: string; name: string; category: "todo" | "doing" | "done" }[];
  transitions?: import("@/lib/workspaces/transition-rules").TransitionRule[];
  rows: TicketRow[];
  /** Server-side total matching the active filters (A2a honest counts). */
  totalTickets?: number;
  /** Cursor for the next server page, or null at the end (A2b). */
  initialNextCursor?: string | null;
  /** Active server-side sort (A2b). */
  initialSort?: TicketSort;
  workspaceSlug: string;
  /** Names for the filter sheet and chips, archived values included. */
  filterSources: FilterSources;
  initialSelectedKey: string | null;
  people: TicketPerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  releases: { id: string; name: string }[];
  components: { id: string; name: string }[];
  /** Project custom fields offered by bulk custom updates (A5). */
  fields?: BulkFieldOption[];
  /** Active server-side filter params (everything except `selected`). */
  filterParams: Record<string, string>;
  queryText: string;
};
