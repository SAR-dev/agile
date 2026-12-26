import { type SQL, type SQLWrapper, sql } from "drizzle-orm";

/**
 * SQL form of the restricted-project rule for list queries: the project is not
 * restricted, or the user is listed on it. Workspace owners are implicit leads;
 * callers skip this filter for them.
 */
export function projectVisibleSql(projectId: SQLWrapper, userId: string): SQL {
  return sql`(not exists (select 1 from "projects" rp where rp.id = ${projectId} and rp.restricted) or exists (select 1 from "project_members" pm where pm.project_id = ${projectId} and pm.user_id = ${userId}))`;
}
