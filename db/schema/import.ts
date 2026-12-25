import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { workspaces } from "./workspaces";

/**
 * Maps an external Atlassian object to the row it was imported as, per
 * workspace: the same source ticket may be imported into a rehearsal workspace
 * and later into the final one. `entityId` is polymorphic (user, project,
 * ticket, comment, page, attachment, sprint), so there is no foreign key on it;
 * the importer is the only writer.
 */
export const importRefs = pgTable(
  "import_refs",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // The natural key of an imported object within one workspace.
    unique("import_refs_workspace_source_external_uq").on(t.workspaceId, t.source, t.externalId),
    index("import_refs_entity_idx").on(t.entityId),
  ],
);

/** One row per import invocation, for resumable runs and the report. */
export const importRuns = pgTable(
  "import_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    source: text("source").notNull(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("running"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    counts: jsonb("counts").$type<Record<string, number>>(),
    report: jsonb("report").$type<Record<string, unknown>>(),
  },
  (t) => [
    index("import_runs_workspace_idx").on(t.workspaceId, t.startedAt),
    check("import_runs_status_check", sql`${t.status} in ('running', 'ready', 'completed', 'failed', 'cancelled')`),
  ],
);
