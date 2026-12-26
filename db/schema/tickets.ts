import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { linkType, ticketEventType, ticketPriority, watchReason } from "./enums";
import { users } from "./identity";
import { labels, projectComponents, projectFields, projectReleases, projects } from "./projects";
import { rankText } from "./rank";
import { sprints } from "./sprints";
import { statuses, ticketTypes, workspaces } from "./workspaces";

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    /** Phase 2: the ticket-type row this ticket carries (the old enum column dropped in 0026). */
    typeId: uuid("type_id")
      .notNull()
      .references(() => ticketTypes.id, { onDelete: "restrict" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => tickets.id, { onDelete: "no action" }),
    title: varchar("title", { length: 255 }).notNull(),
    descriptionJson: jsonb("description_json").$type<Record<string, unknown>>(),
    descriptionText: text("description_text"),
    /** Phase 1: the status row this ticket sits in. */
    statusId: uuid("status_id")
      .notNull()
      .references(() => statuses.id, { onDelete: "restrict" }),
    priority: ticketPriority("priority").notNull().default("medium"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    sprintId: uuid("sprint_id").references(() => sprints.id, { onDelete: "set null" }),
    /** The release this ticket ships in (roadmap Phase 3); null when unplanned. */
    releaseId: uuid("release_id").references(() => projectReleases.id, { onDelete: "set null" }),
    /** The component (sub-area) this ticket belongs to (roadmap Phase 3). */
    componentId: uuid("component_id").references(() => projectComponents.id, { onDelete: "set null" }),
    estimate: numeric("estimate", { precision: 5, scale: 1 }),
    /** Planned start (interactive Gantt roadmap); on or before `dueDate` when both are set. */
    startDate: date("start_date"),
    dueDate: date("due_date"),
    /** Triage queue (B1): API/integration intake waiting for accept/decline/merge. */
    inTriage: boolean("in_triage").notNull().default(false),
    triageSnoozedUntil: timestamp("triage_snoozed_until", { withTimezone: true }),
    triagedAt: timestamp("triaged_at", { withTimezone: true }),
    rank: rankText("rank").notNull(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    unique("tickets_project_number_uq").on(t.projectId, t.number),
    check("tickets_number_positive", sql`${t.number} >= 1`),
    check("tickets_estimate_nonneg", sql`${t.estimate} is null or ${t.estimate} >= 0`),
    check("tickets_start_on_or_before_due", sql`${t.startDate} is null or ${t.dueDate} is null or ${t.startDate} <= ${t.dueDate}`),
    index("tickets_project_sprint_rank_idx").on(t.projectId, t.sprintId, t.rank),
    // The "last rank in the project" lookup. Not partial: deleted tickets keep their rank.
    index("tickets_project_rank_idx").on(t.projectId, t.rank.desc().nullsFirst(), t.id.desc().nullsFirst()),
    index("tickets_project_status_idx").on(t.projectId, t.statusId).where(sql`${t.deletedAt} is null`),
    index("tickets_assignee_idx").on(t.assigneeId).where(sql`${t.deletedAt} is null`),
    index("tickets_parent_idx").on(t.parentId),
    index("tickets_sprint_idx").on(t.sprintId),
    index("tickets_release_idx").on(t.releaseId).where(sql`${t.deletedAt} is null`),
    index("tickets_component_idx").on(t.componentId).where(sql`${t.deletedAt} is null`),
    index("tickets_status_idx").on(t.statusId).where(sql`${t.deletedAt} is null`),
    index("tickets_type_idx").on(t.typeId).where(sql`${t.deletedAt} is null`),
    index("tickets_due_idx").on(t.dueDate).where(sql`${t.deletedAt} is null and ${t.dueDate} is not null`),
    index("tickets_start_idx").on(t.startDate).where(sql`${t.deletedAt} is null and ${t.startDate} is not null`),
    index("tickets_triage_idx").on(t.projectId, t.createdAt).where(sql`${t.deletedAt} is null and ${t.inTriage} = true`),
  ],
);

export const ticketLabels = pgTable(
  "ticket_labels",
  {
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ticketId, t.labelId] }), index("ticket_labels_label_idx").on(t.labelId)],
);

export const ticketLinks = pgTable(
  "ticket_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceTicketId: uuid("source_ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    targetTicketId: uuid("target_ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    type: linkType("type").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("ticket_links_pair_type_uq").on(t.sourceTicketId, t.targetTicketId, t.type),
    index("ticket_links_target_idx").on(t.targetTicketId),
  ],
);

export const ticketWatchers = pgTable(
  "ticket_watchers",
  {
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Why the user watches (F5); the first subscription reason wins. */
    reason: watchReason("reason").notNull().default("manual"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ticketId, t.userId] }), index("ticket_watchers_user_idx").on(t.userId)],
);

export const ticketEvents = pgTable(
  "ticket_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    type: ticketEventType("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ticket_events_ticket_id_idx").on(t.ticketId, t.id.desc()),
    index("ticket_events_type_ticket_created_idx").on(t.type, t.ticketId, t.createdAt),
  ],
);

/**
 * Per-user saved views (A10): project-scoped ticket/board/backlog views plus
 * workspace-scope saved searches (`projectId` null). The `query` jsonb holds
 * either the v2 shape `{ version: 2, params }` (full URL param record) or a
 * legacy `{ chips, query }` row that `toView` converts on read.
 */
export const savedFilters = pgTable(
  "saved_filters",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    query: jsonb("query").$type<Record<string, unknown>>().notNull(),
    /** Phase 5: visible to every project member in the workspace, not just the creator. */
    shared: boolean("shared").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One name per user per scope: project views by (user, project, name),
    // workspace views by (user, workspace, name) — NULL project ids need
    // their own partial unique index (NULLs never compare equal).
    uniqueIndex("saved_filters_user_project_name_uq").on(t.userId, t.projectId, t.name).where(sql`${t.projectId} is not null`),
    uniqueIndex("saved_filters_user_workspace_name_uq").on(t.userId, t.workspaceId, t.name).where(sql`${t.projectId} is null`),
    index("saved_filters_project_idx").on(t.projectId),
    index("saved_filters_user_project_idx").on(t.userId, t.projectId),
    index("saved_filters_user_workspace_created_idx").on(t.userId, t.workspaceId, t.createdAt),
  ],
);

/** Time logged against an ticket, by the hour (minutes). Soft-deleted like comments. */
export const worklogs = pgTable(
  "worklogs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    minutes: integer("minutes").notNull(),
    startedOn: date("started_on").notNull(),
    comment: text("comment").notNull().default(""),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("worklogs_ticket_idx").on(t.ticketId, t.startedOn, t.createdAt), index("worklogs_user_idx").on(t.userId)],
);

/**
 * Structured checklist items on an ticket (B11): acceptance criteria /
 * definition of done, distinct from subtasks. Hard-deleted on removal (the
 * `checklist_changed` event keeps the label in history); cascades with the
 * ticket row. `rank` is the fractional index that fixes display order.
 */
export const ticketChecklistItems = pgTable(
  "ticket_checklist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    done: boolean("done").notNull().default(false),
    rank: rankText("rank").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ticket_checklist_items_ticket_rank_idx").on(t.ticketId, t.rank)],
);

/** Custom field values, one row per (ticket, field); `value` is typed JSON per field kind. */
export const ticketFieldValues = pgTable(
  "ticket_field_values",
  {
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    fieldId: uuid("field_id")
      .notNull()
      .references(() => projectFields.id, { onDelete: "cascade" }),
    value: jsonb("value"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ticketId, t.fieldId] }), index("ticket_field_values_field_idx").on(t.fieldId)],
);
