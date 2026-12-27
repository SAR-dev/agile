import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./identity";
import { projects } from "./projects";
import { workspaces } from "./workspaces";

/** A person's own folder for their chats, shared by the whole workspace. Older rows may still name a project. */
export const aiChatFolders = pgTable(
  "ai_chat_folders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Its own foreign key: the project one below is not checked when `projectId` is null.
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    projectId: uuid("project_id"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    emoji: text("emoji"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "ai_chat_folders_project_same_workspace",
      columns: [t.projectId, t.workspaceId],
      foreignColumns: [projects.id, projects.workspaceId],
    }).onDelete("cascade"),
    index("ai_chat_folders_user_project_idx").on(t.userId, t.projectId),
  ],
);

/** A saved project chat. Private to its author; removed 90 days after the last message unless pinned. */
export const aiChats = pgTable(
  "ai_chats",
  {
    /** Chosen by the browser, so the first question can create the chat. */
    id: uuid("id").primaryKey(),
    // Its own foreign key: the project one below is not checked when `projectId` is null.
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    /** Null for a chat that belongs to no project. */
    projectId: uuid("project_id"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    /** Null means not pinned. Pinned chats are exempt from the chat cap and the retention cleanup. */
    pinnedAt: timestamp("pinned_at", { withTimezone: true }),
    /** Deleting a folder keeps its chats. The service checks that the folder is the chat owner's. */
    folderId: uuid("folder_id").references(() => aiChatFolders.id, { onDelete: "set null" }),
    emoji: text("emoji"),
    /** The ticket or wiki page the chat is about. Both null for any other chat. No foreign key: readers check access. */
    subjectKind: text("subject_kind").$type<"ticket" | "page">(),
    subjectId: uuid("subject_id"),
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
    index("ai_chats_folder_idx").on(t.folderId),
    // "Continue my last chat about this item."
    index("ai_chats_user_subject_idx").on(t.userId, t.subjectKind, t.subjectId, t.updatedAt.desc()).where(sql`${t.subjectId} is not null`),
    check("ai_chats_subject_pair_check", sql`(${t.subjectKind} is null) = (${t.subjectId} is null)`),
    check("ai_chats_subject_kind_check", sql`${t.subjectKind} in ('ticket', 'page')`),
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
    /** Ids of the references a reply was given. Names are resolved on read, under the reader's current access. */
    references: jsonb("reference_ids").$type<{ kind: "ticket" | "page"; id: string }[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ai_chat_messages_chat_seq_uq").on(t.chatId, t.seq),
    uniqueIndex("ai_chat_messages_chat_client_uq").on(t.chatId, t.clientMessageId),
    check("ai_chat_messages_role_check", sql`${t.role} in ('user', 'assistant')`),
  ],
);

/** Tickets and wiki pages attached to a chat. Ids only, never a copy of the content. */
export const aiChatReferences = pgTable(
  "ai_chat_references",
  {
    chatId: uuid("chat_id")
      .notNull()
      .references(() => aiChats.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"ticket" | "page">().notNull(),
    targetId: uuid("target_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.chatId, t.kind, t.targetId] }),
    check("ai_chat_references_kind_check", sql`${t.kind} in ('ticket', 'page')`),
  ],
);

/**
 * A file uploaded to a chat. Every owner column is nullable and set to null on delete, never cascaded:
 * chats are removed by raw SQL, and a cascaded row would leave its object in storage with nothing
 * pointing at it. `sweepChatFiles` removes rows that no message holds, object first.
 */
export const aiChatFiles = pgTable(
  "ai_chat_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "set null" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    /** Null until the question is sent, and again once that question is deleted. */
    messageId: uuid("message_id").references(() => aiChatMessages.id, { onDelete: "set null" }),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    ready: boolean("ready").notNull().default(false),
    extractedText: text("extracted_text"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_chat_files_message_idx").on(t.messageId),
    index("ai_chat_files_workspace_idx").on(t.workspaceId),
    index("ai_chat_files_unsent_idx").on(t.createdAt).where(sql`${t.messageId} is null`),
  ],
);
