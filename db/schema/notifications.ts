import { sql } from "drizzle-orm";
import { boolean, date, index, jsonb, pgTable, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { comments } from "./comments";
import { mentionSource, notificationType } from "./enums";
import { users } from "./identity";
import { tickets } from "./tickets";
import { pageComments, pages } from "./wiki";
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
    ticketId: uuid("ticket_id").references(() => tickets.id, { onDelete: "set null" }),
    commentId: uuid("comment_id").references(() => comments.id, { onDelete: "set null" }),
    pageId: uuid("page_id").references(() => pages.id, { onDelete: "set null" }),
    pageCommentId: uuid("page_comment_id").references(() => pageComments.id, { onDelete: "set null" }),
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
    index("notifications_comment_idx").on(t.commentId),
    index("notifications_created_idx").on(t.createdAt),
    index("notifications_page_comment_idx").on(t.pageCommentId),
    index("notifications_page_idx").on(t.pageId),
    index("notifications_ticket_idx").on(t.ticketId),
    index("notifications_workspace_idx").on(t.workspaceId),
    index("notifications_user_created_idx").on(t.userId, t.createdAt.desc()),
    index("notifications_user_workspace_created_idx").on(t.userId, t.workspaceId, t.createdAt.desc()),
    index("notifications_unread_idx").on(t.userId).where(sql`${t.readAt} is null`),
    index("notifications_email_pending_idx").on(t.createdAt).where(sql`${t.emailPending} = true`),
  ],
);

/**
 * One row per (user, ticket, due date) personal due alert (D7), claimed by the
 * daily scan before notifying — the A11a pattern, keyed by user instead of
 * automation rule. A changed due date is a new row and legitimately refires.
 */
export const ticketDueAlerts = pgTable(
  "ticket_due_alerts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    dueDate: date("due_date").notNull(),
    firedAt: timestamp("fired_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("ticket_due_alerts_user_ticket_due_uq").on(t.userId, t.ticketId, t.dueDate),
    index("ticket_due_alerts_ticket_idx").on(t.ticketId),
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
