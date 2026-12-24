import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { projects as P } from "@/db/schema/projects";

/** A project rule runs only for its project's tickets; a rule without a project runs everywhere. */
export async function rulesForTicket<R extends { projectId?: string | null }>(
  workspaceId: string,
  detail: { projectKey: string },
  rules: R[],
): Promise<R[]> {
  if (!rules.some((rule) => rule.projectId)) return rules;
  const [project] = await db
    .select({ id: P.id })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), eq(P.key, detail.projectKey)))
    .limit(1);
  return rules.filter((rule) => !rule.projectId || rule.projectId === project?.id);
}
