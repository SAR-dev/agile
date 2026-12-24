import { sql } from "drizzle-orm";
import { type AnyPgColumn, check, index, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { tickets } from "./tickets";

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    parentCommentId: uuid("parent_comment_id").references((): AnyPgColumn => comments.id, { onDelete: "cascade" }),
    bodyJson: jsonb("body_json").$type<Record<string, unknown>>().notNull(),
    bodyText: text("body_text").notNull(),
    /** Set while a root thread is closed; replies never carry it. */
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    /** Set while a root thread is pinned as the ticket's summary (at most one per ticket). */
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    pinnedBy: uuid("pinned_by").references(() => users.id, { onDelete: "set null" }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Root pages are keyset-paged newest-first and include tombstones, so the
    // index must NOT exclude soft-deleted rows (`comments_ticket_created_idx`
    // was partial on deleted_at and could never serve these reads).
    index("comments_root_page_idx").on(t.ticketId, t.createdAt.desc(), t.id.desc()).where(sql`${t.parentCommentId} is null`),
    // Bounded latest-reply previews, reply pages and reply counts all walk
    // one parent's replies in (created_at, id) DESC order.
    index("comments_parent_page_idx").on(t.parentCommentId, t.createdAt.desc(), t.id.desc()),
    // The closed-thread list and its count.
    index("comments_closed_root_idx")
      .on(t.ticketId, t.createdAt.desc(), t.id.desc())
      .where(sql`${t.resolvedAt} is not null and ${t.parentCommentId} is null`),
    uniqueIndex("comments_one_pin_idx").on(t.ticketId).where(sql`${t.pinnedAt} is not null and ${t.deletedAt} is null`),
    check("comments_resolved_root_check", sql`${t.resolvedAt} is null or ${t.parentCommentId} is null`),
    check("comments_pinned_root_check", sql`${t.pinnedAt} is null or ${t.parentCommentId} is null`),
  ],
);

export const commentReactions = pgTable(
  "comment_reactions",
  {
    commentId: uuid("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.userId, t.emoji] })],
);
