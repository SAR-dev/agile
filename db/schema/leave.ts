import { sql } from "drizzle-orm";
import { check, date, index, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";
import { workspaces } from "./workspaces";

/** Days a member says they are away, per workspace. All-day, both ends included; members record only their own. */
export const memberLeave = pgTable(
  "member_leave",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("member_leave_workspace_user_idx").on(t.workspaceId, t.userId, t.endsOn),
    check("member_leave_range_check", sql`${t.endsOn} >= ${t.startsOn}`),
  ],
);
