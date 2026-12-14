import { sql } from "drizzle-orm";
import { type AnyPgColumn, index, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { issues } from "./issues";

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    parentCommentId: uuid("parent_comment_id").references((): AnyPgColumn => comments.id, { onDelete: "cascade" }),
    bodyJson: jsonb("body_json").$type<Record<string, unknown>>().notNull(),
    bodyText: text("body_text").notNull(),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Root pages are keyset-paged newest-first and include tombstones, so the
    // index must NOT exclude soft-deleted rows (`comments_issue_created_idx`
    // was partial on deleted_at and could never serve these reads).
    index("comments_root_page_idx").on(t.issueId, t.createdAt.desc(), t.id.desc()).where(sql`${t.parentCommentId} is null`),
    // Bounded latest-reply previews, reply pages and reply counts all walk
    // one parent's replies in (created_at, id) DESC order.
    index("comments_parent_page_idx").on(t.parentCommentId, t.createdAt.desc(), t.id.desc()),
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
