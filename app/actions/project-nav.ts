"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import { countIssues } from "@/lib/issues/read-model";
import { can } from "@/lib/permissions/can";
import { listProjectSpaces, setSpaceProject } from "@/lib/projects/docs";
import type { ProjectIconData } from "@/lib/projects/icons";
import { setProjectSpaceSchema } from "@/lib/projects/schemas";
import * as service from "@/lib/projects/service";
import { getScoped, starredNavRows } from "@/lib/projects/service";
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
    /** Every visible project, for the sidebar title and breadcrumb icons. */
    icons: ProjectIconData[];
    /** Open projects the caller can view, for the sidebar's project switcher. */
    projects: { id: string; key: string; name: string; iconKey: string | null; starred: boolean }[];
  }>
> {
  return runAction(async () => {
    const data = starredNavSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const { projects, spaces } = await starredNavRows(ctx.userId, workspace.id);
    const visibleProjects = projects.filter((project) => can(ctx, "project:view", { workspaceId: workspace.id, projectId: project.id }));
    const starredIds = new Set(visibleProjects.map((project) => project.id));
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
    const switcherProjects = allProjects
      .filter((project) => !project.archivedAt && can(ctx, "project:view", { workspaceId: workspace.id, projectId: project.id }))
      .map((project) => ({
        id: project.id,
        key: project.key,
        name: project.name,
        iconKey: project.iconKey,
        starred: starredIds.has(project.id),
      }));
    return {
      icons,
      projects: switcherProjects,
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

/**
 * Triage availability, open count and linked docs for the shell's project sidebar.
 * Mirrors `starredNavAction`: scoped by workspace slug and project key, authorized
 * through `getScoped`, and cheap enough to call once per project navigation.
 */
export async function projectNavAction(
  input: unknown,
): Promise<ActionResult<{ triageEnabled: boolean; triageCount: number; spaces: { key: string; name: string }[] }>> {
  return runAction(async () => {
    const data = projectNavSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const project = await getScoped(ctx, workspace.id, data.projectKey);
    const spaces = await listProjectSpaces(ctx, workspace.id, project.id);
    const triageCount = project.triageEnabled ? await countIssues(ctx, workspace.id, project.key, { inTriage: true }) : 0;
    return {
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
