import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { rankText } from "./rank";

/**
 * A private note per user, outside every workspace. Only the owner reads or
 * changes a row; `rank` is a fractional key for the user's drag-sorted list.
 * `bodyText` is the plain twin of `bodyJson` used for the list excerpt.
 */
export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    bodyJson: jsonb("body_json").notNull(),
    bodyText: text("body_text").notNull().default(""),
    rank: rankText("rank").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notes_owner_rank_idx").on(t.userId, t.rank), check("notes_title_length_check", sql`char_length(${t.title}) <= 120`)],
);
