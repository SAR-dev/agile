import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./identity";

/**
 * Server-admin actions (CLI role changes, cross-workspace access by a system
 * admin), plus workspace changes that lend someone's permissions.
 */
export const adminAudit = pgTable(
  "admin_audit",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Null for CLI actions, which have no signed-in actor. */
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: uuid("target_id"),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("admin_audit_actor_created_idx").on(t.actorId, t.createdAt),
    index("admin_audit_created_idx").on(t.createdAt),
    index("admin_audit_action_created_idx").on(t.action, t.createdAt.desc()),
  ],
);
