import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, effectiveSpaceAccess, isOwnerIn } from "@/lib/permissions/can";
import { pageVisibleSql } from "@/lib/permissions/page-sql";
import { now } from "@/lib/time";
import { spaceResource } from "@/lib/wiki/shared";
import { listSpaces } from "@/lib/wiki/spaces";
import type { SpaceView } from "@/lib/wiki/types";
import * as projectService from "./service";

/**
 * The project ↔ wiki-space link (D1). `spaces.project_id` is nullable and workspace-scoped:
 * a space can document at most one project, and every read re-checks space access so a linked
 * private space never leaks its name or pages to other project members.
 */

export type ProjectSpace = { id: string; key: string; name: string };

/** Spaces linked to one project that the caller can open, in key order. */
export async function listProjectSpaces(ctx: Ctx, workspaceId: string, projectId: string): Promise<ProjectSpace[]> {
  const rows = await db
    .select({ space: spaces, memberAccess: spaceMembers.access })
    .from(spaces)
    .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
    .where(and(eq(spaces.workspaceId, workspaceId), eq(spaces.projectId, projectId), isNull(spaces.archivedAt)))
    .orderBy(asc(spaces.key));
  return rows
    .filter((row) => effectiveSpaceAccess(ctx, { workspaceId, space: spaceResource(row.space, row.memberAccess) }) !== "none")
    .map((row) => ({ id: row.space.id, key: row.space.key, name: row.space.name }));
}

/**
 * Linked spaces with the details the project Docs page shows (description, page count, last update).
 * Narrowed twice on purpose: `listProjectSpaces` decides which spaces are linked and open to the
 * caller, `listSpaces` supplies the counts, so a private space never appears just because it is linked.
 */
export async function listProjectSpaceDetails(ctx: Ctx, workspaceId: string, projectId: string): Promise<SpaceView[]> {
  const linked = await listProjectSpaces(ctx, workspaceId, projectId);
  if (linked.length === 0) return [];
  const ids = new Set(linked.map((space) => space.id));
  return (await listSpaces(ctx, workspaceId)).filter((space) => ids.has(space.id));
}

/**
 * Link or unlink one space. Requires project management rights AND access to the space itself;
 * both ids are resolved inside the workspace, so a space from another workspace is not found.
 */
export async function setSpaceProject(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  spaceId: string,
  linked: boolean,
): Promise<ProjectSpace> {
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  assertCan(ctx, "project:update", { workspaceId, projectId: project.id });
  const [space] = await db
    .select()
    .from(spaces)
    .where(and(eq(spaces.id, spaceId), eq(spaces.workspaceId, workspaceId), isNull(spaces.archivedAt)))
    .limit(1);
  if (!space) throw new NotFoundError("Space not found");
  const [member] = await db
    .select({ access: spaceMembers.access })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, space.id), eq(spaceMembers.userId, ctx.userId)))
    .limit(1);
  if (effectiveSpaceAccess(ctx, { workspaceId, space: spaceResource(space, member?.access ?? null) }) === "none") {
    throw new NotFoundError("Space not found");
  }
  await db
    .update(spaces)
    .set({ projectId: linked ? project.id : null, updatedAt: now() })
    .where(eq(spaces.id, space.id));
  return { id: space.id, key: space.key, name: space.name };
}

export type ProjectDocRow = { id: string; title: string; spaceKey: string; spaceName: string; updatedAt: string };

/** Recently updated pages across the project's linked spaces, newest first. */
export async function recentProjectDocs(ctx: Ctx, workspaceId: string, projectId: string, limit = 5): Promise<ProjectDocRow[]> {
  const linked = await listProjectSpaces(ctx, workspaceId, projectId);
  if (linked.length === 0) return [];
  const rows = await db
    .select({
      id: pages.id,
      title: pages.title,
      spaceKey: spaces.key,
      spaceName: spaces.name,
      updatedAt: pages.updatedAt,
    })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .where(
      and(
        inArray(
          pages.spaceId,
          linked.map((space) => space.id),
        ),
        isNull(pages.deletedAt),
        isNull(pages.archivedAt),
        // Page restrictions, in the query so the limit counts visible pages only.
        isOwnerIn(ctx, workspaceId) ? undefined : pageVisibleSql(pages.id, workspaceId, ctx.userId),
      ),
    )
    .orderBy(desc(pages.updatedAt))
    .limit(limit);
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}
