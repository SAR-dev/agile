import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { accessRequestStatus, fieldKind, projectRole, releaseState, starTarget } from "./enums";
import { users } from "./identity";
import { rankText } from "./rank";
import { ticketTypes, workspaces } from "./workspaces";

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    key: varchar("key", { length: 10 }).notNull(),
    name: text("name").notNull(),
    description: text("description"),
    /** `preset:<name>`, an `icons/<workspaceId>/<projectId>/<uuid>.<ext>` object key, or null (initials tile). */
    iconKey: text("icon_key"),
    leadId: uuid("lead_id").references(() => users.id, { onDelete: "set null" }),
    /** B6 cycle automation: when on, the daily worker keeps one planned sprint ahead and rolls ended sprints over. */
    cycleEnabled: boolean("cycle_enabled").notNull().default(false),
    cycleWeeks: integer("cycle_weeks").notNull().default(2),
    /** Triage queue (B1): API/integration-created tickets land in the queue when on. */
    triageEnabled: boolean("triage_enabled").notNull().default(false),
    /** When on, accepting a triage ticket requires a non-default priority. */
    triageRequirePriority: boolean("triage_require_priority").notNull().default(false),
    /** Round-robin triage assignees (user ids), assigned at intake when no assignee is supplied. */
    triageAssigneeIds: uuid("triage_assignee_ids").array().notNull().default([]),
    /** Monotonic rotation pointer into `triageAssigneeIds`. */
    triageRotationIndex: integer("triage_rotation_index").notNull().default(0),
    /** Emoji reactions offered on this project's ticket comments, in picker order (system-admin configured, 1–12). */
    reactionEmojis: jsonb("reaction_emojis").$type<string[]>().notNull().default(sql`'["👍","🎉","❤️","👀","🚀"]'::jsonb`),
    /** Explicit access switch: when on, only listed `project_members` (plus workspace owners) keep access. */
    restricted: boolean("restricted").notNull().default(false),
    /** What the AI chat is called inside this project. Null means the default name. */
    chatName: text("chat_name"),
    nextTicketNumber: integer("next_ticket_number").notNull().default(1),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("projects_workspace_key_uq").on(t.workspaceId, t.key),
    index("projects_workspace_idx").on(t.workspaceId),
    check("projects_chat_name_length", sql`char_length(${t.chatName}) between 1 and 30`),
    check("projects_name_length_check", sql`char_length(trim(${t.name})) between 1 and 15`),
    check("projects_cycle_weeks_range", sql`${t.cycleWeeks} between 1 and 12`),
    check("projects_next_ticket_number_positive", sql`${t.nextTicketNumber} >= 1`),
  ],
);

export const labels = pgTable(
  "labels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("labels_project_name_uq").on(t.projectId, t.name)],
);

/** Per-project custom fields (roadmap Phase 2); values live in `ticket_field_values`. */
export const projectFields = pgTable(
  "project_fields",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    label: text("label").notNull(),
    kind: fieldKind("kind").notNull(),
    required: boolean("required").notNull().default(false),
    /** Allowed values for `select` fields; null for other kinds. */
    options: jsonb("options").$type<string[]>(),
    rank: rankText("rank").notNull().default("a0"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("project_fields_project_key_uq").on(t.projectId, t.key), index("project_fields_project_rank_idx").on(t.projectId, t.rank)],
);

/** A named release a project ships toward (roadmap Phase 3); tickets point at it via `release_id`. */
export const projectReleases = pgTable(
  "project_releases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    state: releaseState("state").notNull().default("planned"),
    startDate: date("start_date"),
    releaseDate: date("release_date"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("project_releases_project_name_uq").on(t.projectId, t.name),
    index("project_releases_project_state_idx").on(t.projectId, t.state),
  ],
);

/** A sub-area of the product a project owns (roadmap Phase 3); tickets point at it via `component_id`. */
export const projectComponents = pgTable(
  "project_components",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    leadId: uuid("lead_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("project_components_project_name_uq").on(t.projectId, t.name), index("project_components_project_idx").on(t.projectId)],
);

/** The clonable structure captured by a project template (D5). */
export type ProjectTemplateStructure = {
  fields: { key: string; label: string; kind: string; required: boolean; options: string[] | null }[];
  labels: { name: string; color: string }[];
  components: { name: string; leadId: string | null }[];
  releases: { name: string; state: string; startDate: string | null; releaseDate: string | null }[];
};

/**
 * Workspace project templates (D5): a named snapshot of one project's
 * structure (fields, labels, components, release skeleton) applied when a new
 * project is created from it. Like Jira project templates, it carries project
 * configuration only: wiki spaces are workspace-owned and created separately,
 * so legacy rows that still hold a `spaces` key have it ignored.
 */
export const projectTemplates = pgTable(
  "project_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    structure: jsonb("structure").$type<ProjectTemplateStructure>().notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("project_templates_workspace_name_uq").on(t.workspaceId, t.name)],
);

export type TemplateChecklistItem = { label: string; done: boolean };
export type TemplateSubtask = { title: string; checklist: TemplateChecklistItem[] };

/**
 * Per-project ticket templates (B3): a named starting shape for new tickets of
 * one type — prefilled title/description, checklist, custom-field values and
 * subtask scaffolding. `is_default` marks at most one template per
 * (project, type), enforced by a partial unique index.
 */
export const ticketTemplates = pgTable(
  "ticket_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    typeId: uuid("type_id")
      .notNull()
      .references(() => ticketTypes.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    /** Prefilled ticket title; empty means the creator types their own. */
    title: text("title").notNull().default(""),
    descriptionJson: jsonb("description_json").$type<Record<string, unknown>>(),
    descriptionText: text("description_text"),
    checklist: jsonb("checklist").$type<TemplateChecklistItem[]>().notNull().default([]),
    subtasks: jsonb("subtasks").$type<TemplateSubtask[]>().notNull().default([]),
    /** Custom-field starter values by field id; stale (archived-field) keys are dropped on apply. */
    customValues: jsonb("custom_values").$type<Record<string, unknown>>().notNull().default({}),
    isDefault: boolean("is_default").notNull().default(false),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("ticket_templates_project_name_uq").on(t.projectId, t.name),
    uniqueIndex("ticket_templates_one_default_uq").on(t.projectId, t.typeId).where(sql`${t.isDefault}`),
    index("ticket_templates_project_type_idx").on(t.projectId, t.typeId),
  ],
);

/** One ticket row inside a baseline snapshot (D4); status/assignee names are display labels captured at snapshot time. */
export type BaselineItem = {
  id: string;
  key: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  priority: string;
  assigneeId: string | null;
  assigneeName: string | null;
  sprintId: string | null;
  sprintName: string | null;
  points: number | null;
};

/**
 * Named snapshots of a filtered ticket set (D4 baselines): the resolved
 * filters plus the matching tickets' display fields at capture time. Diffs
 * re-run the stored filters and compare. Immutable — deleted, never edited.
 */
export const baselines = pgTable(
  "baselines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Resolved `TicketFilters` (serializable subset) the snapshot was taken with. */
    filters: jsonb("filters").$type<Record<string, unknown>>().notNull().default({}),
    items: jsonb("items").$type<BaselineItem[]>().notNull().default([]),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("baselines_project_name_uq").on(t.projectId, t.name),
    index("baselines_project_created_idx").on(t.projectId, t.createdAt.desc()),
  ],
);

/**
 * Access requests for restricted projects (E10): a workspace member who is
 * not listed asks; a project lead approves in-app (same shape as triage).
 * At most one pending request per (project, user).
 */
export const projectAccessRequests = pgTable(
  "project_access_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    message: text("message"),
    status: accessRequestStatus("status").notNull().default("pending"),
    decidedBy: uuid("decided_by").references(() => users.id, { onDelete: "restrict" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("project_access_requests_one_pending_uq").on(t.projectId, t.userId).where(sql`${t.status} = 'pending'`),
    index("project_access_requests_project_status_idx").on(t.projectId, t.status, t.createdAt),
  ],
);

/**
 * Per-project roles (roadmap Phase 11). Rows assign a role; they do not by
 * themselves restrict anything. `projects.restricted` decides whether unlisted
 * members keep access.
 */
export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: projectRole("role").notNull().default("member"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index("project_members_user_idx").on(t.userId)],
);

/**
 * Auditable trail of per-project role changes (E3): one row per actual
 * add/remove/role change, written in the same transaction as the change.
 * `fromRole`/`toRole` are null on the "not listed" side.
 */
export const projectMemberChanges = pgTable(
  "project_member_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    targetUserId: uuid("target_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    fromRole: projectRole("from_role"),
    toRole: projectRole("to_role"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("project_member_changes_project_created_idx").on(t.projectId, t.createdAt.desc())],
);

export const stars = pgTable(
  "stars",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: starTarget("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.targetType, t.targetId] })],
);
