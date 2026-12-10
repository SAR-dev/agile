import { eq } from "drizzle-orm";
import { db } from "@/db/index";
import { importRefs } from "@/db/schema/import";
import { sprints } from "@/db/schema/sprints";
import type { JiraReadResult } from "@/lib/import/jira-model";
import { refFor } from "./refs";
import type { ImportContext, ImportOutcome, WarnFn } from "./types";

export async function writeSourceSprints(
  context: ImportContext,
  sourceSprints: NonNullable<JiraReadResult["sprints"]>,
  sourceKey: string,
  projectId: string,
  outcome: ImportOutcome,
  warn: WarnFn,
): Promise<Map<string, typeof sprints.$inferSelect>> {
  // --- sprints from the source (Agile API) ------------------------------------
  const sprintById = new Map<string, typeof sprints.$inferSelect>();
  let activeSeen = false;
  for (const source of sourceSprints) {
    const externalId = `sprint:${sourceKey}:${source.externalId}`;
    let sprintId = await refFor(context.workspace.id, "jira", externalId);
    if (!sprintId) {
      let state: "planned" | "active" | "completed" =
        source.state === "closed" ? "completed" : source.state === "active" ? "active" : "planned";
      if (state === "active" && activeSeen) {
        state = "planned";
        warn({
          code: "sprint.multiple-active",
          message: `"${source.name}" is a second active sprint; imported as planned`,
          item: source.name,
        });
      }
      if (state === "active") activeSeen = true;
      const [sprint] = await db
        .insert(sprints)
        .values({
          projectId,
          name: source.name,
          goal: source.goal ?? null,
          startDate: source.startDate ? source.startDate.slice(0, 10) : null,
          endDate: source.endDate ? source.endDate.slice(0, 10) : null,
          state,
          startedAt: source.startDate ? new Date(source.startDate) : null,
          completedAt: source.completeDate ? new Date(source.completeDate) : null,
        })
        .returning();
      if (sprint) {
        sprintId = sprint.id;
        await db
          .insert(importRefs)
          .values({ workspaceId: context.workspace.id, source: "jira", externalId, entityType: "sprint", entityId: sprintId })
          .onConflictDoNothing();
        outcome.counts.sprints = (outcome.counts.sprints ?? 0) + 1;
      }
    }
    if (sprintId) {
      const [row] = await db.select().from(sprints).where(eq(sprints.id, sprintId)).limit(1);
      if (row) sprintById.set(sprintId, row);
    }
  }
  return sprintById;
}
