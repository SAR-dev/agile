import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { importRefs } from "@/db/schema/import";
import { projects } from "@/db/schema/projects";
import type { JiraSourceTicket } from "@/lib/import/jira-model";
import { refFor } from "./refs";
import type { ImportContext, ImportOutcome, WarnFn } from "./types";

export async function resolveProject(
  context: ImportContext,
  sourceKey: string,
  projectTickets: JiraSourceTicket[],
  outcome: ImportOutcome,
  warn: WarnFn,
): Promise<string | null> {
  // --- project -----------------------------------------------------------------
  let projectId = await refFor(context.workspace.id, "jira", `project:${sourceKey}`);
  if (!projectId) {
    const [existing] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(and(eq(projects.workspaceId, context.workspace.id), eq(projects.key, sourceKey)))
      .limit(1);
    projectId = existing?.id ?? null;
    if (!projectId) {
      const [created] = await db
        .insert(projects)
        .values({
          workspaceId: context.workspace.id,
          key: sourceKey,
          name: ({ SRCT: "SourceTree for Windows" } as Record<string, string>)[sourceKey] ?? `${sourceKey} Project`,
        })
        .returning({ id: projects.id });
      projectId = created?.id ?? null;
    }
    if (projectId) {
      await db
        .insert(importRefs)
        .values({
          workspaceId: context.workspace.id,
          source: "jira",
          externalId: `project:${sourceKey}`,
          entityType: "project",
          entityId: projectId,
        })
        .onConflictDoNothing();
    }
  }
  if (!projectId) {
    outcome.failed += projectTickets.length;
    warn({ code: "project.failed", message: `Could not resolve project ${sourceKey}` });
    return null;
  }
  return projectId;
}
