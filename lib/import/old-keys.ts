/**
 * Old Jira keys stay resolvable after a migration (decision D3): import_refs
 * remembers `ticket:<OLD-KEY>`, so `OLD-123` can redirect to the imported ticket.
 */
import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { importRefs } from "@/db/schema/import";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";

/** The new `KEY-N` for an imported source key, or null when it was not imported. */
export async function resolveImportedKey(workspaceId: string, sourceKey: string): Promise<string | null> {
  const [ref] = await db
    .select({ entityId: importRefs.entityId })
    .from(importRefs)
    .where(
      and(
        eq(importRefs.workspaceId, workspaceId),
        eq(importRefs.source, "jira"),
        eq(importRefs.externalId, `ticket:${sourceKey.toUpperCase()}`),
      ),
    )
    .limit(1);
  if (!ref) return null;
  const [ticket] = await db
    .select({ key: projects.key, number: tickets.number })
    .from(tickets)
    .innerJoin(projects, eq(projects.id, tickets.projectId))
    .where(and(eq(tickets.id, ref.entityId), eq(projects.workspaceId, workspaceId)))
    .limit(1);
  return ticket ? `${ticket.key}-${ticket.number}` : null;
}
