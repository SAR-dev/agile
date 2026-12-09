/**
 * Old Jira keys stay resolvable after a migration (decision D3): import_refs
 * remembers `issue:<OLD-KEY>`, so `OLD-123` can redirect to the imported issue.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { importRefs } from "@/db/schema/import";
import { issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";

/** The new `KEY-N` for an imported source key, or null when it was not imported. */
export async function resolveImportedKey(workspaceId: string, sourceKey: string): Promise<string | null> {
  const [ref] = await db
    .select({ entityId: importRefs.entityId })
    .from(importRefs)
    .where(
      and(
        eq(importRefs.workspaceId, workspaceId),
        eq(importRefs.source, "jira"),
        eq(importRefs.externalId, `issue:${sourceKey.toUpperCase()}`),
      ),
    )
    .limit(1);
  if (!ref) return null;
  const [issue] = await db
    .select({ key: projects.key, number: issues.number })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(and(eq(issues.id, ref.entityId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  return issue ? `${issue.key}-${issue.number}` : null;
}
