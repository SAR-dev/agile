import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import type { todoSourceType } from "@/db/schema/enums";
import { users } from "@/db/schema/identity";
import { issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";
import { pageComments, pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import { type Ctx, can } from "@/lib/permissions/can";
import { formatIssueKey } from "@/lib/utils";
import { accessColumns, accessJoins, canRead } from "@/lib/wiki/page-visibility";

export type TodoSourceType = (typeof todoSourceType.enumValues)[number];

export type TodoSource = {
  id: string;
  /** Linked text: `KEY-1 · Title`, a page title, or for a comment where it was made. */
  target: string;
  /** Comment author, for comment sources. */
  author?: string;
  href: string;
};

type Loader = (ctx: Ctx, workspaceId: string, ids: string[]) => Promise<TodoSource[]>;

const issueHref = (slug: string, key: string) => `/w/${slug}/issues/${key}`;
const commentAnchor = (id: string) => `?comment=${id}#comment-${id}`;

const issueSources: Loader = async (ctx, workspaceId, ids) => {
  const rows = await db
    .select({
      id: issues.id,
      number: issues.number,
      title: issues.title,
      projectId: projects.id,
      projectKey: projects.key,
      slug: workspaces.slug,
    })
    .from(issues)
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
    .where(and(inArray(issues.id, ids), eq(projects.workspaceId, workspaceId), isNull(issues.deletedAt)));
  return rows
    .filter((row) => can(ctx, "issue:view", { workspaceId, projectId: row.projectId }))
    .map((row) => {
      const key = formatIssueKey(row.projectKey, row.number);
      return { id: row.id, target: `${key} · ${row.title}`, href: issueHref(row.slug, key) };
    });
};

const commentSources: Loader = async (ctx, workspaceId, ids) => {
  const rows = await db
    .select({
      id: comments.id,
      author: users.name,
      number: issues.number,
      projectId: projects.id,
      projectKey: projects.key,
      slug: workspaces.slug,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .innerJoin(issues, eq(issues.id, comments.issueId))
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
    .where(and(inArray(comments.id, ids), eq(projects.workspaceId, workspaceId), isNull(comments.deletedAt), isNull(issues.deletedAt)));
  return rows
    .filter((row) => can(ctx, "issue:view", { workspaceId, projectId: row.projectId }))
    .map((row) => {
      const key = formatIssueKey(row.projectKey, row.number);
      return { id: row.id, target: key, author: row.author, href: `${issueHref(row.slug, key)}${commentAnchor(row.id)}` };
    });
};

const pageColumns = { ...accessColumns, spaceKey: spaces.key, slug: workspaces.slug };

const pageSources: Loader = async (ctx, workspaceId, ids) => {
  const joins = accessJoins(ctx);
  const rows = await db
    .select(pageColumns)
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .innerJoin(workspaces, eq(workspaces.id, spaces.workspaceId))
    .leftJoin(spaceMembers, joins.spaceMembersJoin)
    .leftJoin(pagePermissions, joins.pagePermissionsJoin)
    .where(and(inArray(pages.id, ids), eq(spaces.workspaceId, workspaceId), isNull(pages.deletedAt)));
  return rows
    .filter((row) => canRead(ctx, workspaceId, row))
    .map((row) => ({ id: row.id, target: row.title, href: `/w/${row.slug}/wiki/${row.spaceKey}/${row.id}` }));
};

const pageCommentSources: Loader = async (ctx, workspaceId, ids) => {
  const joins = accessJoins(ctx);
  const rows = await db
    .select({ ...pageColumns, commentId: pageComments.id, author: users.name })
    .from(pageComments)
    .innerJoin(users, eq(users.id, pageComments.authorId))
    .innerJoin(pages, eq(pages.id, pageComments.pageId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .innerJoin(workspaces, eq(workspaces.id, spaces.workspaceId))
    .leftJoin(spaceMembers, joins.spaceMembersJoin)
    .leftJoin(pagePermissions, joins.pagePermissionsJoin)
    .where(
      and(inArray(pageComments.id, ids), eq(spaces.workspaceId, workspaceId), isNull(pageComments.deletedAt), isNull(pages.deletedAt)),
    );
  return rows
    .filter((row) => canRead(ctx, workspaceId, row))
    .map((row) => ({
      id: row.commentId,
      target: row.title,
      author: row.author,
      href: `/w/${row.slug}/wiki/${row.spaceKey}/${row.id}${commentAnchor(row.commentId)}`,
    }));
};

const LOADERS: Record<TodoSourceType, Loader> = {
  issue: issueSources,
  page: pageSources,
  comment: commentSources,
  page_comment: pageCommentSources,
};

/**
 * The sources of one type the caller can see in this workspace. Creating a to-do and
 * listing it go through here, so both apply the same access rule.
 */
export async function loadSources(ctx: Ctx, workspaceId: string, type: TodoSourceType, ids: string[]): Promise<TodoSource[]> {
  return ids.length === 0 ? [] : LOADERS[type](ctx, workspaceId, ids);
}
