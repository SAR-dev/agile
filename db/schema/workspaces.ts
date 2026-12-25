import { sql } from "drizzle-orm";
import { bigint, boolean, check, index, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { citext } from "./citext";
import { parentRule, statusCategory, workspaceRole } from "./enums";
import { users } from "./identity";
import { rankText } from "./rank";

export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: citext("slug").notNull().unique(),
  name: text("name").notNull(),
  iconKey: text("icon_key"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  /** Per-workspace attachment quota override in bytes; null uses the default. */
  attachmentQuotaBytes: bigint("attachment_quota_bytes", { mode: "number" }),
  createdBy: uuid("created_by")
    .notNull()
    .references(() => users.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const memberships = pgTable(
  "memberships",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: workspaceRole("role").notNull().default("member"),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "restrict" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index("memberships_user_idx").on(t.userId)],
);

export const invites = pgTable(
  "invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    email: citext("email").notNull(),
    role: workspaceRole("role").notNull().default("member"),
    tokenHash: text("token_hash").notNull().unique(),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedBy: uuid("accepted_by").references(() => users.id, { onDelete: "restrict" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    /** Issued by the system plane (admin UI / CLI create-workspace); only these can claim a pre-created account. */
    setup: boolean("setup").notNull().default(false),
    /** Inviter's UI language, used for the invite email and the invitee's first setting. */
    locale: text("locale"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("invites_workspace_idx").on(t.workspaceId),
    // One active invite per email per workspace (hand-written in 0001_initial_schema.sql;
    // declared here so drizzle-kit snapshots see it — see db/handwritten-migrations.json).
    uniqueIndex("invites_one_active_per_email_idx")
      .on(t.workspaceId, t.email)
      .where(sql`${t.acceptedAt} is null and ${t.revokedAt} is null`),
  ],
);

/**
 * Workspace ticket statuses (roadmap Phase 1). `key` is the stable slug stored
 * in events/filters; `category` drives completion/reporting; `color` picks one
 * of the three Warm Paper status token sets (todo/progress/done).
 */
export const statuses = pgTable(
  "statuses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    category: statusCategory("category").notNull(),
    color: text("color").notNull().default("todo"),
    rank: rankText("rank").notNull().default("a0"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("statuses_workspace_key_uq").on(t.workspaceId, t.key), index("statuses_workspace_rank_idx").on(t.workspaceId, t.rank)],
);

/**
 * Workspace ticket types (roadmap Phase 2). `key` is the stable slug; `color`
 * picks one of the existing type-dot token sets; `parentRule` drives nesting.
 */
export const ticketTypes = pgTable(
  "ticket_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    color: text("color").notNull().default("task"),
    parentRule: parentRule("parent_rule").notNull(),
    rank: rankText("rank").notNull().default("a0"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("ticket_types_workspace_key_uq").on(t.workspaceId, t.key),
    index("ticket_types_workspace_rank_idx").on(t.workspaceId, t.rank),
  ],
);

/**
 * Legal status transitions per ticket type (D2). A type with no rows is
 * unrestricted; once rows exist only the listed edges are allowed (staying
 * in the same status is always fine). `requiredFields` names ticket fields
 * that must hold a value for the transition to succeed.
 */
export const statusTransitions = pgTable(
  "status_transitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    typeId: uuid("type_id")
      .notNull()
      .references(() => ticketTypes.id, { onDelete: "cascade" }),
    fromStatusId: uuid("from_status_id")
      .notNull()
      .references(() => statuses.id, { onDelete: "cascade" }),
    toStatusId: uuid("to_status_id")
      .notNull()
      .references(() => statuses.id, { onDelete: "cascade" }),
    requiredFields: jsonb("required_fields").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("status_transitions_edge_uq").on(t.typeId, t.fromStatusId, t.toStatusId),
    index("status_transitions_type_from_idx").on(t.typeId, t.fromStatusId),
    index("status_transitions_from_status_idx").on(t.fromStatusId),
    index("status_transitions_to_status_idx").on(t.toStatusId),
    check("status_transitions_required_fields_array", sql`jsonb_typeof(${t.requiredFields}) = 'array'`),
  ],
);
