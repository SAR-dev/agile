import { type SQL, type SQLWrapper, sql } from "drizzle-orm";

/**
 * SQL form of the page read ACL (`pageAccessOf`) for list and count queries: a
 * restricted page needs a grant row, an inheriting one uses the space member row
 * or the space default. The page must belong to the workspace. Workspace owners
 * reach every page; callers skip this filter for them.
 */
export function pageVisibleSql(pageId: SQLWrapper, workspaceId: string, userId: string): SQL {
  return sql`exists (select 1 from "pages" vp
    join "spaces" vs on vs.id = vp.space_id
    left join "space_members" vsm on vsm.space_id = vs.id and vsm.user_id = ${userId}
    left join "page_permissions" vpp on vpp.page_id = vp.id and vpp.user_id = ${userId}
    where vp.id = ${pageId} and vs.workspace_id = ${workspaceId}
      and coalesce(case when vp.inherit_space_access then coalesce(vsm.access, vs.default_access) else vpp.access end, 'none') <> 'none')`;
}
