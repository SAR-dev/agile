import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { projects } from "./projects";
import { rankText } from "./rank";
import { statuses, ticketTypes, workspaces } from "./workspaces";

/**
 * A named, reusable set of statuses and transitions. Every workspace has one
 * default workflow, created and filled by database triggers (see the
 * `workflow_defaults` migration) so no insert path can leave it behind.
 */
export const workflows = pgTable(
  "workflows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    /**
     * Set on the workflow that mirrors a ticket type's `status_transitions`
     * rules; new projects are assigned it for that type. Goes away with
     * `status_transitions`.
     */
    legacyTypeId: uuid("legacy_type_id").references(() => ticketTypes.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("workflows_workspace_idx").on(t.workspaceId),
    uniqueIndex("workflows_one_default_idx").on(t.workspaceId).where(sql`${t.isDefault}`),
    unique("workflows_legacy_type_uq").on(t.legacyTypeId),
  ],
);

/** The statuses a workflow uses, in board order. */
export const workflowStatuses = pgTable(
  "workflow_statuses",
  {
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    statusId: uuid("status_id")
      .notNull()
      .references(() => statuses.id, { onDelete: "cascade" }),
    rank: rankText("rank").notNull().default("a0"),
  },
  (t) => [primaryKey({ columns: [t.workflowId, t.statusId] }), index("workflow_statuses_status_idx").on(t.statusId)],
);

/** One allowed move. A null `fromStatusId` means "from any status". */
export const workflowTransitions = pgTable(
  "workflow_transitions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    fromStatusId: uuid("from_status_id"),
    toStatusId: uuid("to_status_id").notNull(),
    /** Button label; null shows the target status name. */
    name: text("name"),
    /** `TransitionConditions` from lib/workspaces/workflow-conditions.ts. */
    conditions: jsonb("conditions").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("workflow_transitions_edge_uq").on(t.workflowId, t.fromStatusId, t.toStatusId).nullsNotDistinct(),
    // Both ends must be statuses of the same workflow.
    foreignKey({
      name: "workflow_transitions_from_fk",
      columns: [t.workflowId, t.fromStatusId],
      foreignColumns: [workflowStatuses.workflowId, workflowStatuses.statusId],
    }).onDelete("cascade"),
    foreignKey({
      name: "workflow_transitions_to_fk",
      columns: [t.workflowId, t.toStatusId],
      foreignColumns: [workflowStatuses.workflowId, workflowStatuses.statusId],
    }).onDelete("cascade"),
    index("workflow_transitions_from_idx").on(t.workflowId, t.fromStatusId),
    index("workflow_transitions_to_idx").on(t.workflowId, t.toStatusId),
    check("workflow_transitions_no_self", sql`${t.fromStatusId} is distinct from ${t.toStatusId}`),
    check("workflow_transitions_conditions_object", sql`jsonb_typeof(${t.conditions}) = 'object'`),
  ],
);

/** Which workflow a project uses, optionally per ticket type (null = every type). */
export const workflowAssignments = pgTable(
  "workflow_assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    typeId: uuid("type_id").references(() => ticketTypes.id, { onDelete: "cascade" }),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => workflows.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("workflow_assignments_project_type_uq").on(t.projectId, t.typeId).nullsNotDistinct(),
    index("workflow_assignments_type_idx").on(t.typeId),
    index("workflow_assignments_workflow_idx").on(t.workflowId),
  ],
);
