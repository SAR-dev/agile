import { sql } from "drizzle-orm";
import { date, index, numeric, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sprintOutcome, sprintState } from "./enums";
import { projects } from "./projects";
import { tickets } from "./tickets";

export const sprints = pgTable(
  "sprints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    goal: text("goal"),
    startDate: date("start_date"),
    endDate: date("end_date"),
    state: sprintState("state").notNull().default("planned"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("sprints_project_state_idx").on(t.projectId, t.state),
    // One active sprint per project, enforced by the database (race-safe start).
    uniqueIndex("sprints_one_active_per_project_idx").on(t.projectId).where(sql`${t.state} = 'active'`),
  ],
);

export const sprintTicketHistory = pgTable(
  "sprint_ticket_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sprintId: uuid("sprint_id")
      .notNull()
      .references(() => sprints.id, { onDelete: "cascade" }),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
    outcome: sprintOutcome("outcome"),
    estimateAtAdd: numeric("estimate_at_add", { precision: 5, scale: 1 }),
    estimateAtEnd: numeric("estimate_at_end", { precision: 5, scale: 1 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("sprint_ticket_history_sprint_idx").on(t.sprintId),
    index("sprint_ticket_history_ticket_idx").on(t.ticketId),
    // One open history row per (sprint, ticket) — hand-written in 0002_search.sql,
    // declared here so snapshots see it (see db/handwritten-migrations.json).
    uniqueIndex("sprint_ticket_history_open_idx").on(t.ticketId).where(sql`${t.removedAt} is null`),
    index("sprint_ticket_history_sprint_added_idx").on(t.sprintId, t.addedAt),
  ],
);
