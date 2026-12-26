import { sql } from "drizzle-orm";
import { bigint, check, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { attachmentStatus, feedbackKind, feedbackStatus } from "./enums";
import { users } from "./identity";

/**
 * The instance-wide feedback board (`lib/feedback/`). Deliberately not tied to a
 * workspace or project: every signed-in user reads every row. Posts, replies and
 * photos are soft-deleted.
 */
export const feedbackPosts = pgTable(
  "feedback_posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: feedbackKind("kind").notNull(),
    title: text("title").notNull(),
    /** Plain text only; links are made clickable at render time (`lib/feedback/links.ts`). */
    body: text("body").notNull(),
    status: feedbackStatus("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("feedback_posts_created_idx").on(t.createdAt).where(sql`${t.deletedAt} is null`),
    index("feedback_posts_author_idx").on(t.authorId),
  ],
);

export const feedbackReplies = pgTable(
  "feedback_replies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id")
      .notNull()
      .references(() => feedbackPosts.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("feedback_replies_post_idx").on(t.postId, t.createdAt).where(sql`${t.deletedAt} is null`),
    index("feedback_replies_author_idx").on(t.authorId),
  ],
);

/** The composite key is what limits each user to one vote per post. */
export const feedbackVotes = pgTable(
  "feedback_votes",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => feedbackPosts.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] }), index("feedback_votes_user_idx").on(t.userId)],
);

/** A photo has no parent until the post or reply that uses it is created. */
export const feedbackPhotos = pgTable(
  "feedback_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    uploaderId: uuid("uploader_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    postId: uuid("post_id").references(() => feedbackPosts.id, { onDelete: "cascade" }),
    replyId: uuid("reply_id").references(() => feedbackReplies.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    originalSizeBytes: bigint("original_size_bytes", { mode: "number" }),
    storageKey: text("storage_key").notNull().unique(),
    status: attachmentStatus("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("feedback_photos_post_idx").on(t.postId).where(sql`${t.deletedAt} is null`),
    index("feedback_photos_reply_idx").on(t.replyId).where(sql`${t.deletedAt} is null`),
    index("feedback_photos_uploader_idx").on(t.uploaderId).where(sql`${t.deletedAt} is null`),
    index("feedback_photos_unattached_idx").on(t.createdAt).where(sql`${t.postId} is null and ${t.replyId} is null`),
    index("feedback_photos_deleted_idx").on(t.deletedAt).where(sql`${t.deletedAt} is not null`),
    check("feedback_photos_one_parent", sql`num_nonnulls(${t.postId}, ${t.replyId}) <= 1`),
    check("feedback_photos_size_nonneg", sql`${t.sizeBytes} >= 0`),
  ],
);
