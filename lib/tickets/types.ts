import type { db } from "@/db/index";
import type { ticketEvents as IE } from "@/db/schema/tickets";
import { tickets as I } from "@/db/schema/tickets";
import type { StatusCategory } from "@/lib/workspaces/statuses";
import type { ParentRule } from "@/lib/workspaces/ticket-types";

export type Row = Pick<typeof I.$inferSelect, keyof typeof LIST>;
export type DetailRow = Row & {
  descriptionText: string | null;
  descriptionJson: Record<string, unknown> | null;
  dueDate: string | null;
  startDate: string | null;
  resolvedAt: Date | null;
  triagedAt: Date | null;
};
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type EventType = typeof IE.$inferSelect.type;
export type Person = { id: string; name: string; avatarUrl?: string | null };
/** Why a user watches an ticket (F5); mirrors the `watch_reason` enum. */
export type WatchReason = "reporter" | "assignee" | "mentioned" | "commenter" | "manual";
export type WatcherPerson = Person & { reason: WatchReason };
export type Label = { id: string; name: string; color: string };
/** One checklist item on an ticket (B11); mirrors `ticket_checklist_items`. */
export type ChecklistItemView = { id: string; label: string; done: boolean };
export type Change = { type: EventType; payload: Record<string, unknown> };

export const LIST = {
  id: I.id,
  projectId: I.projectId,
  createdAt: I.createdAt,
  number: I.number,
  typeId: I.typeId,
  parentId: I.parentId,
  title: I.title,
  statusId: I.statusId,
  priority: I.priority,
  assigneeId: I.assigneeId,
  reporterId: I.reporterId,
  sprintId: I.sprintId,
  releaseId: I.releaseId,
  componentId: I.componentId,
  estimate: I.estimate,
  rank: I.rank,
  updatedAt: I.updatedAt,
  startDate: I.startDate,
  dueDate: I.dueDate,
  inTriage: I.inTriage,
  triageSnoozedUntil: I.triageSnoozedUntil,
};
export const DETAIL = {
  ...LIST,
  descriptionText: I.descriptionText,
  descriptionJson: I.descriptionJson,
  dueDate: I.dueDate,
  startDate: I.startDate,
  resolvedAt: I.resolvedAt,
  triagedAt: I.triagedAt,
};
export type TicketEvent = {
  id: string;
  actor: Person;
  type: string;
  payload: Record<string, unknown>;
  createdAt: string;
  /** Display names for the ids in `payload` (people, sprints, releases, components, labels, parent ticket keys), resolved on the server. */
  names?: Record<string, string>;
};
/**
 * Resolved (id/key-based) filter model executed in SQL by `listTickets` — the
 * one execution path for the tickets list, board server loads and search.
 * Name-based queries (JQL-lite) are resolved to this shape before execution.
 */
export type TicketFilters = {
  status?: string;
  category?: StatusCategory;
  /** Exclude done-category tickets (the "open" chip). */
  openOnly?: boolean;
  type?: string;
  /** Tickets of any of these type keys. */
  types?: string[];
  assigneeId?: string | null;
  /** Tickets assigned to any of these users. */
  assigneeIds?: string[];
  unassigned?: boolean;
  /** Only tickets this user watches (F4 watching chip/widget). */
  watchingUserId?: string;
  sprintId?: string | null;
  sprintState?: "planned" | "active" | "completed";
  releaseId?: string | null;
  componentId?: string | null;
  parentId?: string;
  /** Everything below this ticket (children, their subtasks, and so on), not the ticket itself. */
  ancestorId?: string;
  /** Tickets carrying at least one of these labels. */
  labelIds?: string[];
  priorities?: string[];
  blockedOnly?: boolean;
  dueFrom?: string;
  dueTo?: string;
  /** Due strictly before this ISO date (overdue windows). */
  dueBefore?: string;
  noDueDate?: boolean;
  /** Keep tickets whose start/due span overlaps `[from, to]` (calendar windows). */
  overlappingDates?: { from: string; to: string };
  /** Tickets with neither a start nor a due date (the calendar's unscheduled tray). */
  undated?: boolean;
  /** Tickets with a start date, a due date or both (the project timeline); the inverse of `undated`. */
  dated?: boolean;
  /** Custom-field equality checks (typed values, compared as jsonb). */
  customEquals?: { fieldId: string; value: unknown }[];
  search?: string;
  /** JQL-lite filters typed in the search box; combined with the rest by AND. */
  jql?: import("@/lib/search/query").ParsedSearch;
  limit?: number;
  before?: string;
  /** Id of the row `before` came from; breaks ties between equal ranks. */
  beforeId?: string;
  /** Server-side sort for `listTicketsPage` (A2b); ignored by the legacy `listTickets` window. */
  sort?: import("./pagination").TicketSort;
  /** Opaque cursor from a previous `listTicketsPage` result (A2b). */
  cursor?: string;
  /** Triage queue membership (B1). */
  inTriage?: boolean;
  /** Triage snooze visibility: items currently waiting vs snoozed vs either (B1). */
  triageSnoozed?: "visible" | "snoozed" | "any";
};
type Base = {
  id: string;
  key: string;
  createdAt: string;
  projectKey: string;
  number: number;
  title: string;
  /** Ticket type key (stable slug), its display name, and its dot colour token. */
  type: string;
  typeName: string;
  typeColor: string;
  typeParentRule: ParentRule;
  /** Status key (stable slug), its display name, and its reporting category. */
  status: string;
  statusName: string;
  category: StatusCategory;
  priority: Row["priority"];
};
type Meta = {
  assignee: Person | null;
  reporter: Person;
  points: number | null;
  labels: Label[];
  epicTitle: string | null;
  sprintId: string | null;
  sprintName: string | null;
  releaseId: string | null;
  releaseName: string | null;
  componentId: string | null;
  componentName: string | null;
  /** Fractional index inside its list; needed to re-order without a full reload. */
  rank: string | null;
  updatedAt: string;
  startDate: string | null;
  dueDate: string | null;
  inTriage: boolean;
  triageSnoozedUntil: string | null;
  /** Direct parent ticket, when this ticket is a child/subtask. */
  parentId: string | null;
  childDone: number;
  childTotal: number;
  /** Summed estimates of direct children (done children separately). */
  childPoints: number;
  childDonePoints: number;
  /** Checklist rollup (B11): done items / total items on this ticket. */
  checklistDone: number;
  checklistTotal: number;
  blocked: boolean;
};
type Extra = {
  description: string;
  descriptionJson: Record<string, unknown> | null;
  /** Custom field values by field id (detail views only). */
  customFields: Record<string, unknown>;
  startDate: string | null;
  dueDate: string | null;
  /** When the ticket first reached `done`, not the last time anything changed. */
  resolvedAt: string | null;
  triagedAt: string | null;
  parentKey: string | null;
  watchers: WatcherPerson[];
  watching: boolean;
  /** Checklist items in display order (B11, detail views only). */
  checklist: ChecklistItemView[];
  events: TicketEvent[];
  children: TicketSummary[];
  linked: { type: string; ticket: TicketSummary }[];
  /** Meeting this ticket was created from (idea D), when it came from an action item. */
  meeting: { id: string; title: string; archived: boolean } | null;
};
export type TicketSummary = Base & Meta;
export type TicketDetail = TicketSummary & Extra;

export type LinkRelation = "blocks" | "is blocked by" | "relates to" | "duplicates" | "is duplicated by";

// Stored rows are canonical: `blocks` points blocker → blocked, `duplicates`
// points dup → original, and `relates` is symmetric. The other wording of a
// relation stores the row from the opposite side.
const _RELATION_STORAGE: Record<LinkRelation, { source: "self" | "other"; type: "blocks" | "relates" | "duplicates" }> = {
  blocks: { source: "self", type: "blocks" },
  "is blocked by": { source: "other", type: "blocks" },
  "relates to": { source: "self", type: "relates" },
  duplicates: { source: "self", type: "duplicates" },
  "is duplicated by": { source: "other", type: "duplicates" },
};

export type LinkableTicket = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
  type: string;
  typeName: string;
  typeColor: string;
};

export type CreateTicketOptions = {
  /** Who is creating, for "Assign to me". */
  currentUserId: string;
  projects: { key: string; name: string }[];
  statuses: { key: string; name: string }[];
  people: { id: string; name: string }[];
  sprints: { id: string; name: string; state: "planned" | "active" | "completed" }[];
  labels: { id: string; name: string; color: string }[];
  types: { id: string; key: string; name: string; color: string; parentRule: ParentRule }[];
  fields: import("@/lib/projects/fields").ProjectFieldView[];
  releases: { id: string; name: string }[];
  components: { id: string; name: string }[];
  parents: { id: string; projectKey: string; number: number; title: string }[];
  /** Ticket templates of the requested project (B3), for the dialog picker. */
  templates: { id: string; name: string; typeKey: string; title: string; isDefault: boolean }[];
};

/**
 * Everything the create dialog needs for a workspace and project, loaded fresh when
 * the dialog opens or the project changes. Every entry point (global `C`, a board
 * column, a backlog section, the tickets list) goes through this, so none of them can
 * offer a stale or missing set of members, sprints, labels and parents.
 */
