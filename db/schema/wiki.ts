import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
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
import { citext } from "./citext";
import { spaceAccess } from "./enums";
import { users } from "./identity";
import { projects } from "./projects";
import { rankText } from "./rank";
import { tickets } from "./tickets";
import { workspaces } from "./workspaces";

export const spaces = pgTable(
  "spaces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    key: varchar("key", { length: 10 }).notNull(),
    name: text("name").notNull(),
    description: text("description"),
    icon: text("icon"),
    defaultAccess: spaceAccess("default_access").notNull().default("edit"),
    /** Optional project this space documents (D1); one space belongs to at most one project. */
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("spaces_workspace_key_uq").on(t.workspaceId, t.key),
    index("spaces_workspace_idx").on(t.workspaceId),
    index("spaces_project_idx").on(t.projectId),
  ],
);

export const spaceMembers = pgTable(
  "space_members",
  {
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    access: spaceAccess("access").notNull().default("view"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.spaceId, t.userId] }), index("space_members_user_idx").on(t.userId)],
);

export const pages = pgTable(
  "pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => pages.id, { onDelete: "no action" }),
    title: text("title").notNull(),
    rank: rankText("rank").notNull().default("a0"),
    // The FK to page_versions is deferrable and added in a custom migration.
    currentVersionId: uuid("current_version_id"),
    contentText: text("content_text"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    /** Accountable owner for keeping the page current (C1); must be able to view the page. */
    ownerId: uuid("owner_id").references(() => users.id, { onDelete: "set null" }),
    /** Last verification (C1): who checked it, when, and when it is next due for review. */
    verifiedById: uuid("verified_by_id").references(() => users.id, { onDelete: "restrict" }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    reviewDueOn: date("review_due_on"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    /** False means only row grants in `page_permissions` decide access (owners/admins bypass). */
    inheritSpaceAccess: boolean("inherit_space_access").notNull().default(true),
  },
  (t) => [
    index("pages_parent_idx").on(t.parentId),
    index("pages_space_parent_rank_idx").on(t.spaceId, t.parentId, t.rank).where(sql`${t.deletedAt} is null`),
    index("pages_space_review_idx").on(t.spaceId, t.reviewDueOn).where(sql`${t.deletedAt} is null and ${t.archivedAt} is null`),
  ],
);

/** Page watch subscriptions (C3/F9): notified on publish/edit/comment while they retain view access. */
export const pageWatchers = pgTable(
  "page_watchers",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.userId] }), index("page_watchers_user_idx").on(t.userId)],
);

/** Whole-space watch subscriptions (C3/F9); page-level access still filters fan-out per page. */
export const spaceWatchers = pgTable(
  "space_watchers",
  {
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.spaceId, t.userId] }), index("space_watchers_user_idx").on(t.userId)],
);

/** Per-page access grants, consulted only while the page does not inherit space access. */
export const pagePermissions = pgTable(
  "page_permissions",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    access: spaceAccess("access").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("page_permissions_page_user_uq").on(t.pageId, t.userId), index("page_permissions_user_idx").on(t.userId)],
);

/** Emoji reactions on a whole page (one row per user per emoji). */
export const pageReactions = pgTable(
  "page_reactions",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: varchar("emoji", { length: 16 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("page_reactions_page_user_emoji_uq").on(t.pageId, t.userId, t.emoji)],
);

/** Daily page-view totals (no per-user tracking); summed for the page header count. */
export const pageDailyViews = pgTable(
  "page_daily_views",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    views: integer("views").notNull().default(0),
  },
  (t) => [unique("page_daily_views_page_day_uq").on(t.pageId, t.day), check("page_daily_views_nonneg", sql`${t.views} >= 0`)],
);

export const pageVersions = pgTable(
  "page_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    title: text("title").notNull(),
    contentJson: jsonb("content_json").$type<Record<string, unknown>>().notNull(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    message: text("message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("page_versions_page_number_uq").on(t.pageId, t.versionNumber), unique("page_versions_id_page_uq").on(t.id, t.pageId)],
);

export const pageDrafts = pgTable(
  "page_drafts",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    baseVersionId: uuid("base_version_id").references(() => pageVersions.id, { onDelete: "set null" }),
    title: text("title"),
    contentJson: jsonb("content_json").$type<Record<string, unknown>>(),
    /** The author's own document from before a conflicting publish was merged; lets "Overwrite" survive a reload. */
    premergeContentJson: jsonb("premerge_content_json").$type<Record<string, unknown>>(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.userId] })],
);

export const pageComments = pgTable(
  "page_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    parentCommentId: uuid("parent_comment_id").references((): AnyPgColumn => pageComments.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    bodyJson: jsonb("body_json").$type<Record<string, unknown>>().notNull(),
    bodyText: text("body_text").notNull(),
    anchorJson: jsonb("anchor_json").$type<Record<string, unknown>>(),
    anchorVersionId: uuid("anchor_version_id").references(() => pageVersions.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    /** Set while a root thread is pinned as the page's summary (at most one per page). */
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    pinnedBy: uuid("pinned_by").references(() => users.id, { onDelete: "set null" }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("page_comments_parent_comment_idx").on(t.parentCommentId),
    index("page_comments_page_created_idx").on(t.pageId, t.createdAt).where(sql`${t.deletedAt} is null`),
    // The closed-thread list and its count.
    index("page_comments_closed_root_idx")
      .on(t.pageId, t.createdAt.desc(), t.id.desc())
      .where(sql`${t.resolvedAt} is not null and ${t.parentCommentId} is null`),
    uniqueIndex("page_comments_one_pin_idx").on(t.pageId).where(sql`${t.pinnedAt} is not null and ${t.deletedAt} is null`),
    check("page_comments_resolved_root_check", sql`${t.resolvedAt} is null or ${t.parentCommentId} is null`),
    check("page_comments_pinned_root_check", sql`${t.pinnedAt} is null or ${t.parentCommentId} is null`),
  ],
);

/** Emoji reactions on page comments (mirrors `comment_reactions` for ticket comments). */
export const pageCommentReactions = pgTable(
  "page_comment_reactions",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => pageComments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId, t.emoji] }), index("page_comment_reactions_user_idx").on(t.userId)],
);

export const pageTicketRefs = pgTable(
  "page_ticket_refs",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.pageId, t.ticketId] }), index("page_ticket_refs_ticket_idx").on(t.ticketId)],
);

export const pageTemplates = pgTable(
  "page_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    contentJson: jsonb("content_json").$type<Record<string, unknown>>(),
    isBuiltin: boolean("is_builtin").notNull().default(false),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("page_templates_workspace_idx").on(t.workspaceId)],
);

// The plan calls these page_ticket_refs / page_templates; these aliases match the agreed export contract.
export const pageLinks = pageTicketRefs;
export const templates = pageTemplates;

/** One row per page-to-page link found in a published version; rewritten with every new version. */
export const pageBacklinks = pgTable(
  "page_backlinks",
  {
    sourcePageId: uuid("source_page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    targetPageId: uuid("target_page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.sourcePageId, t.targetPageId] }), index("page_backlinks_target_idx").on(t.targetPageId)],
);

/**
 * Free-form labels on a wiki page (Phase 3). Lowercased, case-insensitive and
 * unique per page. Separate from the project-scoped ticket `labels` table.
 * Workspace ownership is reached through `pages.space_id`, so every query joins
 * pages and spaces and filters by workspace.
 */
export const pageLabels = pgTable(
  "page_labels",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    label: citext("label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("page_labels_page_label_uq").on(t.pageId, t.label), index("page_labels_label_idx").on(t.label)],
);
