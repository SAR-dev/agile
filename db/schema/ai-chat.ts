import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { projects } from "./projects";

/** A saved project chat. Private to its author; removed 90 days after the last message. */
export const aiChats = pgTable(
  "ai_chats",
  {
    /** Chosen by the browser, so the first question can create the chat. */
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    projectId: uuid("project_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The project must belong to the workspace.
    foreignKey({
      name: "ai_chats_project_same_workspace",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    index("ai_chats_user_project_updated_idx").on(t.userId, t.projectId, t.updatedAt.desc()),
    index("ai_chats_updated_idx").on(t.updatedAt),
  ],
);

export const aiChatMessages = pgTable(
  "ai_chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => aiChats.id, { onDelete: "cascade" }),
    /** Questions take odd numbers and each reply the number after its question. */
    seq: integer("seq").notNull(),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    /** The browser's id for a question, so a retry reuses the saved row. */
    clientMessageId: text("client_message_id"),
    finishReason: text("finish_reason").$type<"stop" | "length" | "aborted" | "error">(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ai_chat_messages_chat_seq_uq").on(t.chatId, t.seq),
    uniqueIndex("ai_chat_messages_chat_client_uq").on(t.chatId, t.clientMessageId),
    check("ai_chat_messages_role_check", sql`${t.role} in ('user', 'assistant')`),
  ],
);
