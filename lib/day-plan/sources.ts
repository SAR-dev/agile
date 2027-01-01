import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { users } from "@/db/schema/identity";
import { meetings } from "@/db/schema/meetings";
import { projects } from "@/db/schema/projects";
import { tickets } from "@/db/schema/tickets";
import { pageComments, pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { workspaces } from "@/db/schema/workspaces";
import type { Ctx } from "@/lib/permissions/can";
import { can } from "@/lib/permissions/can";
import { formatTicketKey } from "@/lib/utils";
import { accessColumns, accessJoins, canRead } from "@/lib/wiki/page-visibility";
import type { PlanSourceRef, WorkPlanSourceType } from "./types";

/** Source reference key, matching how titles are looked up in one batch. */
export const sourceKey = (type: WorkPlanSourceType, id: string) => `${type}:${id}`;

/** A linked source resolved to its display text and link. */
export type LinkedSource = PlanSourceRef & { author?: string };

type Loader = (ctx: Ctx, workspaceId: string, ids: string[]) => Promise<LinkedSource[]>;

const ticketHref = (slug: string, key: string) => `/w/${slug}/tickets/${key}`;
const commentAnchor = (id: string) => `?comment=${id}#comment-${id}`;

const ticketSources: Loader = async (ctx, workspaceId, ids) => {
  const rows = await db
    .select({
      id: tickets.id,
      number: tickets.number,
      title: tickets.title,
      projectId: projects.id,
      projectKey: projects.key,
      slug: workspaces.slug,
    })
    .from(tickets)
    .innerJoin(projects, eq(projects.id, tickets.projectId))
    .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
    .where(and(inArray(tickets.id, ids), eq(projects.workspaceId, workspaceId), isNull(tickets.deletedAt)));
  return rows
    .filter((row) => can(ctx, "ticket:view", { workspaceId, projectId: row.projectId }))
    .map((row) => {
      const key = formatTicketKey(row.projectKey, row.number);
      return { id: row.id, target: `${key} · ${row.title}`, href: ticketHref(row.slug, key) };
    });
};

const commentSources: Loader = async (ctx, workspaceId, ids) => {
  const rows = await db
    .select({
      id: comments.id,
      author: users.name,
      number: tickets.number,
      projectId: projects.id,
      projectKey: projects.key,
      slug: workspaces.slug,
    })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .innerJoin(tickets, eq(tickets.id, comments.ticketId))
    .innerJoin(projects, eq(projects.id, tickets.projectId))
    .innerJoin(workspaces, eq(workspaces.id, projects.workspaceId))
    .where(and(inArray(comments.id, ids), eq(projects.workspaceId, workspaceId), isNull(comments.deletedAt), isNull(tickets.deletedAt)));
  return rows
    .filter((row) => can(ctx, "ticket:view", { workspaceId, projectId: row.projectId }))
    .map((row) => {
      const key = formatTicketKey(row.projectKey, row.number);
      return { id: row.id, target: key, author: row.author, href: `${ticketHref(row.slug, key)}${commentAnchor(row.id)}` };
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

const LOADERS: Record<Exclude<WorkPlanSourceType, "meeting" | "text">, Loader> = {
  ticket: ticketSources,
  page: pageSources,
  comment: commentSources,
  page_comment: pageCommentSources,
};

/** The linked sources of one type the caller can see in this workspace. */
export async function loadSources(
  ctx: Ctx,
  workspaceId: string,
  type: Exclude<WorkPlanSourceType, "meeting" | "text">,
  ids: string[],
): Promise<LinkedSource[]> {
  return ids.length === 0 ? [] : LOADERS[type](ctx, workspaceId, ids);
}

async function meetingSources(workspaceId: string, ids: string[]): Promise<PlanSourceRef[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: meetings.id, title: meetings.title, slug: workspaces.slug })
    .from(meetings)
    .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
    .where(and(inArray(meetings.id, ids), eq(meetings.workspaceId, workspaceId), isNull(meetings.archivedAt)));
  return rows.map((row) => ({ id: row.id, target: row.title, href: `/w/${row.slug}/meetings/${row.id}` }));
}

/**
 * Resolves plan sources to titles and links for one viewer. Tickets, pages and
 * comments go through the access-aware loaders above; meetings are scoped to the
 * workspace. A source that is gone or unreadable is simply absent from the map,
 * and its item renders as unavailable.
 */
export async function loadPlanSources(
  ctx: Ctx,
  workspaceId: string,
  refs: { sourceType: WorkPlanSourceType; sourceId: string; plainText?: string | null }[],
): Promise<Map<string, PlanSourceRef>> {
  const out = new Map<string, PlanSourceRef>();
  // Plain-text items resolve to themselves: no lookup, no link.
  for (const ref of refs) {
    if (ref.sourceType === "text" && ref.plainText)
      out.set(sourceKey("text", ref.sourceId), { id: ref.sourceId, target: ref.plainText, href: "" });
  }
  for (const type of ["ticket", "page", "comment", "page_comment"] as const) {
    const ids = refs.filter((ref) => ref.sourceType === type).map((ref) => ref.sourceId);
    if (ids.length === 0) continue;
    for (const source of await loadSources(ctx, workspaceId, type, ids)) out.set(sourceKey(type, source.id), source);
  }
  const meetingIds = refs.filter((ref) => ref.sourceType === "meeting").map((ref) => ref.sourceId);
  for (const source of await meetingSources(workspaceId, meetingIds)) out.set(sourceKey("meeting", source.id), source);
  return out;
}
