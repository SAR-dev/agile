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
import { issueEventType, issuePriority, linkType, watchReason } from "./enums";
import { users } from "./identity";
import { labels, projectComponents, projectFields, projectReleases, projects } from "./projects";
import { rankText } from "./rank";
import { sprints } from "./sprints";
import { issueTypes, statuses, workspaces } from "./workspaces";

export const issues = pgTable(
  "issues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    /** Phase 2: the issue-type row this issue carries (the old enum column dropped in 0026). */
    typeId: uuid("type_id")
      .notNull()
      .references(() => issueTypes.id, { onDelete: "restrict" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => issues.id, { onDelete: "no action" }),
    title: varchar("title", { length: 255 }).notNull(),
    descriptionJson: jsonb("description_json").$type<Record<string, unknown>>(),
    descriptionText: text("description_text"),
    /** Phase 1: the status row this issue sits in. */
    statusId: uuid("status_id")
      .notNull()
      .references(() => statuses.id, { onDelete: "restrict" }),
    priority: issuePriority("priority").notNull().default("medium"),
    assigneeId: uuid("assignee_id").references(() => users.id, { onDelete: "set null" }),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    sprintId: uuid("sprint_id").references(() => sprints.id, { onDelete: "set null" }),
    /** The release this issue ships in (roadmap Phase 3); null when unplanned. */
    releaseId: uuid("release_id").references(() => projectReleases.id, { onDelete: "set null" }),
    /** The component (sub-area) this issue belongs to (roadmap Phase 3). */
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
    unique("issues_project_number_uq").on(t.projectId, t.number),
    check("issues_number_positive", sql`${t.number} >= 1`),
    check("issues_estimate_nonneg", sql`${t.estimate} is null or ${t.estimate} >= 0`),
    check("issues_start_on_or_before_due", sql`${t.startDate} is null or ${t.dueDate} is null or ${t.startDate} <= ${t.dueDate}`),
    index("issues_project_sprint_rank_idx").on(t.projectId, t.sprintId, t.rank),
    index("issues_project_status_idx").on(t.projectId, t.statusId).where(sql`${t.deletedAt} is null`),
    index("issues_assignee_idx").on(t.assigneeId).where(sql`${t.deletedAt} is null`),
    index("issues_parent_idx").on(t.parentId),
    index("issues_sprint_idx").on(t.sprintId),
    index("issues_release_idx").on(t.releaseId).where(sql`${t.deletedAt} is null`),
    index("issues_component_idx").on(t.componentId).where(sql`${t.deletedAt} is null`),
    index("issues_status_idx").on(t.statusId).where(sql`${t.deletedAt} is null`),
    index("issues_type_idx").on(t.typeId).where(sql`${t.deletedAt} is null`),
    index("issues_due_idx").on(t.dueDate).where(sql`${t.deletedAt} is null and ${t.dueDate} is not null`),
    index("issues_start_idx").on(t.startDate).where(sql`${t.deletedAt} is null and ${t.startDate} is not null`),
    index("issues_triage_idx").on(t.projectId, t.createdAt).where(sql`${t.deletedAt} is null and ${t.inTriage} = true`),
  ],
);

export const issueLabels = pgTable(
  "issue_labels",
  {
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.issueId, t.labelId] }), index("issue_labels_label_idx").on(t.labelId)],
);

export const issueLinks = pgTable(
  "issue_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceIssueId: uuid("source_issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    targetIssueId: uuid("target_issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    type: linkType("type").notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("issue_links_pair_type_uq").on(t.sourceIssueId, t.targetIssueId, t.type),
    index("issue_links_target_idx").on(t.targetIssueId),
  ],
);

export const issueWatchers = pgTable(
  "issue_watchers",
  {
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Why the user watches (F5); the first subscription reason wins. */
    reason: watchReason("reason").notNull().default("manual"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.issueId, t.userId] }), index("issue_watchers_user_idx").on(t.userId)],
);

export const issueEvents = pgTable(
  "issue_events",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    type: issueEventType("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("issue_events_issue_id_idx").on(t.issueId, t.id.desc()),
    index("issue_events_type_issue_created_idx").on(t.type, t.issueId, t.createdAt),
  ],
);

/**
 * Per-user saved views (A10): project-scoped issue/board/backlog views plus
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
    index("saved_filters_user_project_idx").on(t.userId, t.projectId),
    index("saved_filters_user_workspace_created_idx").on(t.userId, t.workspaceId, t.createdAt),
  ],
);

/** Time logged against an issue, by the hour (minutes). Soft-deleted like comments. */
export const worklogs = pgTable(
  "worklogs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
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
  (t) => [index("worklogs_issue_idx").on(t.issueId, t.startedOn, t.createdAt), index("worklogs_user_idx").on(t.userId)],
);

/**
 * Structured checklist items on an issue (B11): acceptance criteria /
 * definition of done, distinct from subtasks. Hard-deleted on removal (the
 * `checklist_changed` event keeps the label in history); cascades with the
 * issue row. `rank` is the fractional index that fixes display order.
 */
export const issueChecklistItems = pgTable(
  "issue_checklist_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    done: boolean("done").notNull().default(false),
    rank: rankText("rank").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("issue_checklist_items_issue_rank_idx").on(t.issueId, t.rank)],
);

/** Custom field values, one row per (issue, field); `value` is typed JSON per field kind. */
export const issueFieldValues = pgTable(
  "issue_field_values",
  {
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    fieldId: uuid("field_id")
      .notNull()
      .references(() => projectFields.id, { onDelete: "cascade" }),
    value: jsonb("value"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.issueId, t.fieldId] }), index("issue_field_values_field_idx").on(t.fieldId)],
);
