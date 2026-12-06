import { sql } from "drizzle-orm";
import { boolean, index, jsonb, pgTable, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { mentionSource, notificationType } from "./enums";
import { users } from "./identity";
import { workspaces } from "./workspaces";

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "restrict" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    type: notificationType("type").notNull(),
    issueId: uuid("issue_id"),
    commentId: uuid("comment_id"),
    pageId: uuid("page_id"),
    pageCommentId: uuid("page_comment_id"),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    readAt: timestamp("read_at", { withTimezone: true }),
    emailPending: boolean("email_pending").notNull().default(false),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("notifications_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("notifications_unread_idx").on(t.userId).where(sql`${t.readAt} is null`),
    index("notifications_email_pending_idx").on(t.createdAt).where(sql`${t.emailPending} = true`),
  ],
);

export const mentions = pgTable(
  "mentions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceType: mentionSource("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("mentions_source_user_uq").on(t.sourceType, t.sourceId, t.userId),
    index("mentions_user_created_idx").on(t.userId, t.createdAt.desc()),
  ],
);
