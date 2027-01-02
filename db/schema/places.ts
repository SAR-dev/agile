import { sql } from "drizzle-orm";
import { check, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { workspaces } from "./workspaces";

/** Bookable places (rooms) of a workspace. Archived, never deleted, so past meetings keep their place. */
export const places = pgTable(
  "places",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    capacity: integer("capacity"),
    note: text("note"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Target of the meetings' composite foreign key: a meeting cannot book another workspace's place.
    unique("places_id_workspace_unique").on(t.id, t.workspaceId),
    uniqueIndex("places_active_name_unique").on(t.workspaceId, sql`lower(${t.name})`).where(sql`${t.archivedAt} is null`),
    check("places_capacity_check", sql`${t.capacity} is null or ${t.capacity} > 0`),
  ],
);
