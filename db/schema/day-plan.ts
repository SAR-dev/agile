import { sql } from "drizzle-orm";
import { boolean, date, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { workPlanSource, workPlanStatus } from "./enums";
import { users } from "./identity";
import { rankText } from "./rank";
import { workspaces } from "./workspaces";

/**
 * One entry of a person's daily work plan (docs/reports/day-plan-plan.md).
 * `sourceType`/`sourceId` point at an ticket, wiki page, ticket comment, page
 * comment or meeting with no foreign key (as in todos), so deleting a source
 * keeps its recorded time. `hiddenFromOthers` removes the row from every other
 * person's view. The row is unique per person, day and source.
 */
export const workPlanItems = pgTable(
  "work_plan_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Calendar day the person planned it for, in their timezone. */
    day: date("day").notNull(),
    sourceType: workPlanSource("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    status: workPlanStatus("status").notNull().default("planned"),
    /** Fractional rank for the day's order (`lib/rank.ts`). */
    rank: rankText("rank").notNull(),
    note: text("note"),
    hiddenFromOthers: boolean("hidden_from_others").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("work_plan_items_one_per_source_idx").on(t.userId, t.workspaceId, t.day, t.sourceType, t.sourceId),
    index("work_plan_items_day_idx").on(t.workspaceId, t.userId, t.day, t.rank),
    index("work_plan_items_source_idx").on(t.sourceType, t.sourceId),
  ],
);

/**
 * A timed piece of work on a plan item: started and ended by hand, several may
 * run at once (also across items), and a closed browser does not stop them.
 * `endedAt` null means running; at most one running session per item.
 */
export const workSessions = pgTable(
  "work_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planItemId: uuid("plan_item_id")
      .notNull()
      .references(() => workPlanItems.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("work_sessions_running_per_item_idx").on(t.planItemId).where(sql`${t.endedAt} is null`),
    index("work_sessions_user_time_idx").on(t.workspaceId, t.userId, t.startedAt),
  ],
);
