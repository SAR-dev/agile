"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import type { HomeViewCounts } from "@/lib/nav/views";
import { filterCounts } from "@/lib/notifications/service";
import { can, isProjectLead } from "@/lib/permissions/can";
import { listProjectSpaces, setSpaceProject } from "@/lib/projects/docs";
import type { ProjectIconData } from "@/lib/projects/icons";
import { setProjectSpaceSchema } from "@/lib/projects/schemas";
import * as service from "@/lib/projects/service";
import { getScoped, starredNavRows } from "@/lib/projects/service";
import { getActiveSprint, listActiveForWorkspace } from "@/lib/sprints/queries";
import { countTickets } from "@/lib/tickets/read-model";
import { listSavedFilters } from "@/lib/tickets/saved-filters";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";
import { refreshWorkspacePages, requireCtx, runAction } from "./_result";

/**
 * Shell navigation actions: the starred switcher, the project sidebar's triage
 * badge and the project ↔ wiki-space link. Kept out of projects.ts so the
 * action module stays under the size ratchet; they are read-mostly and scoped
 * by workspace slug + project key.
 */

const starredNavSchema = z.object({ ws: z.string().min(1).max(64) });
const projectNavSchema = z.object({ ws: z.string().min(1).max(64), projectKey: z.string().min(1).max(12) });

/** Starred projects and spaces for the sidebar's STARRED section, scoped to the caller's workspace. */
export async function starredNavAction(input: unknown): Promise<
  ActionResult<{
    items: { id: string; label: string; href: string; kind: "project" | "space"; project?: ProjectIconData }[];
    /** Open (not archived) projects the caller can view, for the rail: starred first, then by key. */
    projects: (ProjectIconData & { name: string; starred: boolean })[];
    /** Every visible project, for the sidebar title and breadcrumb icons. */
    icons: ProjectIconData[];
    /** Project name by key for every project the caller can view, for the project sidebar header. */
    names: Record<string, string>;
  }>
> {
  return runAction(async () => {
    const data = starredNavSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const { projects, spaces } = await starredNavRows(ctx.userId, workspace.id);
    const visibleProjects = projects.filter((project) => can(ctx, "project:view", { workspaceId: workspace.id, projectId: project.id }));
    const accessibleSpaceIds = new Set(
      (await listSpaces(ctx, workspace.id)).filter((space) => space.access !== "none").map((space) => space.id),
    );
    const visibleSpaces = spaces.filter((space) => accessibleSpaceIds.has(space.id));
    const allProjects = await service.listForWorkspace(ctx, workspace.id);
    const icons = allProjects.map((project) => ({
      projectId: project.id,
      projectKey: project.key,
      iconKey: project.iconKey,
    }));
    const names = Object.fromEntries(
      allProjects
        .filter((project) => can(ctx, "project:view", { workspaceId: workspace.id, projectId: project.id }))
        .map((project) => [project.key, project.name]),
    );
    // `allProjects` is already permission-filtered and ordered by key; the sort is stable.
    const starredIds = new Set(projects.map((project) => project.id));
    const railProjects = allProjects
      .filter((project) => !project.archivedAt)
      .sort((a, b) => Number(starredIds.has(b.id)) - Number(starredIds.has(a.id)))
      .map((project) => ({
        projectId: project.id,
        projectKey: project.key,
        iconKey: project.iconKey,
        name: project.name,
        starred: starredIds.has(project.id),
      }));
    return {
      projects: railProjects,
      icons,
      names,
      items: [
        ...visibleProjects.map((project) => ({
          id: `project:${project.id}`,
          label: project.name,
          // The project root honors the user's Overview/Board landing preference.
          href: `/w/${workspace.slug}/p/${project.key}`,
          kind: "project" as const,
          project: { projectId: project.id, projectKey: project.key, iconKey: project.iconKey },
        })),
        ...visibleSpaces.map((space) => ({
          id: `space:${space.id}`,
          label: space.name,
          href: `/w/${workspace.slug}/wiki/${space.key}`,
          kind: "space" as const,
        })),
      ],
    };
  });
}

/** The caller's workspaces for the sidebar's workspace menu. Loaded when the menu opens. */
export async function myWorkspacesAction(): Promise<ActionResult<{ id: string; slug: string; name: string; iconKey: string | null }[]>> {
  return runAction(async () => {
    const ctx = await requireCtx();
    const rows = await workspaceService.listForUser(ctx);
    return rows.map(({ id, slug, name, iconKey }) => ({ id, slug, name, iconKey }));
  });
}

/**
 * Triage availability, open count and linked docs for the shell's project sidebar.
 * Mirrors `starredNavAction`: scoped by workspace slug
 * and project key, authorized through `getScoped`, and cheap enough to call once
 * per project navigation.
 */
export async function projectNavAction(input: unknown): Promise<
  ActionResult<{
    canManageProject: boolean;
    triageEnabled: boolean;
    triageCount: number;
    spaces: { key: string; name: string }[];
    /** The running sprint for the sidebar's project card, or null. */
    sprint: { name: string; startDate: string | null; endDate: string | null } | null;
  }>
> {
  return runAction(async () => {
    const data = projectNavSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const project = await getScoped(ctx, workspace.id, data.projectKey);
    const spaces = await listProjectSpaces(ctx, workspace.id, project.id);
    const triageCount = project.triageEnabled ? await countTickets(ctx, workspace.id, project.key, { inTriage: true }) : 0;
    const active = await getActiveSprint(ctx, workspace.id, project.key);
    return {
      sprint: active ? { name: active.name, startDate: active.startDate, endDate: active.endDate } : null,
      canManageProject: isProjectLead(ctx, workspace.id, project.id),
      triageEnabled: project.triageEnabled,
      triageCount,
      spaces: spaces.map((space) => ({ key: space.key, name: space.name })),
    };
  });
}

/** Link or unlink a wiki space to a project (D1); needs project management and space access. */
export async function setProjectSpaceAction(input: unknown): Promise<ActionResult<{ id: string; key: string; name: string }>> {
  return runAction(async () => {
    const data = setProjectSpaceSchema.parse(input);
    const ctx = await requireCtx();
    const space = await setSpaceProject(ctx, data.workspaceId, data.projectKey, data.spaceId, data.linked);
    refreshWorkspacePages();
    return space;
  });
}

/**
 * Counts for the Home view list (section 7). Loaded by the shell after first
 * paint, like the notification and project counts; one call covers every badge.
 */
export async function homeNavAction(input: unknown): Promise<ActionResult<HomeViewCounts>> {
  return runAction(async () => {
    const data = starredNavSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const [assigned, watching, notifications, activeSprints, savedViews] = await Promise.all([
      countTickets(ctx, workspace.id, undefined, { assigneeId: ctx.userId, openOnly: true }),
      countTickets(ctx, workspace.id, undefined, { watchingUserId: ctx.userId, openOnly: true }),
      filterCounts(ctx, workspace.id),
      listActiveForWorkspace(ctx, workspace.id),
      listSavedFilters(ctx, workspace.id),
    ]);
    return {
      assigned,
      watching,
      mentions: notifications.mentions,
      mentionsUnread: notifications.mentions > 0,
      sprints: activeSprints.length,
      saved: savedViews.length,
    };
  });
}
