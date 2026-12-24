import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { todoSourceType } from "./enums";
import { users } from "./identity";
import { workspaces } from "./workspaces";

/**
 * A private to-do list per user and workspace. Only the owner reads or changes a row.
 * `sourceType`/`sourceId` are set when the item was made from an ticket, wiki page,
 * ticket comment (`comment`) or wiki page comment (`page_comment`), and are empty for typed items. There is no foreign key on the source: an
 * item whose source is gone or out of reach is hidden on read (`lib/todos/visibility.ts`).
 */
export const todos = pgTable(
  "todos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    bodyJson: jsonb("body_json").notNull(),
    sourceType: todoSourceType("source_type"),
    sourceId: uuid("source_id"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("todos_owner_list_idx").on(t.workspaceId, t.userId, t.doneAt, t.createdAt),
    uniqueIndex("todos_one_open_per_source_idx").on(t.userId, t.sourceType, t.sourceId).where(sql`${t.doneAt} IS NULL`),
    check("todos_source_pair_check", sql`(${t.sourceType} IS NULL) = (${t.sourceId} IS NULL)`),
  ],
);
