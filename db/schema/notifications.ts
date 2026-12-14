import { sql } from "drizzle-orm";
import { boolean, date, index, jsonb, pgTable, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { mentionSource, notificationType } from "./enums";
import { users } from "./identity";
import { issues } from "./issues";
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
    /** Snoozed until this instant (B2 inbox): hidden from the inbox until then. */
    snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
    /** Archived from the inbox (B2): hidden everywhere except the Archived tab. */
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    emailPending: boolean("email_pending").notNull().default(false),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("notifications_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("notifications_user_workspace_created_idx").on(t.userId, t.workspaceId, t.createdAt.desc()),
    index("notifications_unread_idx").on(t.userId).where(sql`${t.readAt} is null`),
    index("notifications_email_pending_idx").on(t.createdAt).where(sql`${t.emailPending} = true`),
  ],
);

/**
 * One row per (user, issue, due date) personal due alert (D7), claimed by the
 * daily scan before notifying — the A11a pattern, keyed by user instead of
 * automation rule. A changed due date is a new row and legitimately refires.
 */
export const issueDueAlerts = pgTable(
  "issue_due_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    issueId: uuid("issue_id")
      .notNull()
      .references(() => issues.id, { onDelete: "cascade" }),
    dueDate: date("due_date").notNull(),
    firedAt: timestamp("fired_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("issue_due_alerts_user_issue_due_uq").on(t.userId, t.issueId, t.dueDate),
    index("issue_due_alerts_issue_idx").on(t.issueId),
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
