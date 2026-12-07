"use server";

import { z } from "zod";
import type { ActionResult } from "@/lib/action-result";
import * as projectService from "@/lib/projects/service";
import { globalSearch, type PaletteData } from "@/lib/search/service";
import * as workspaceService from "@/lib/workspaces/service";
import { requireCtx, runAction } from "./_result";

export const paletteSearchSchema = z.object({
  ws: z.string().min(1).max(64),
  q: z.string().max(200).default(""),
});

/**
 * Data behind the command palette: FTS hits for the current query plus the
 * workspace-scoped projects, people and default project the palette and the
 * global create dialog need. Workspace access is resolved from the session.
 */
export async function paletteSearchAction(input: unknown): Promise<ActionResult<PaletteData>> {
  return runAction(async () => {
    const data = paletteSearchSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const [hits, projects, members] = await Promise.all([
      globalSearch(ctx, workspace.id, { q: data.q, issueLimit: 6, pageLimit: 6 }),
      projectService.listForWorkspace(ctx, workspace.id),
      workspaceService.listMembers(ctx, workspace.slug),
    ]);
    const active = projects.filter((project) => project.archivedAt === null);
    return {
      workspaceId: workspace.id,
      projects: active.map((project) => ({ key: project.key, name: project.name })),
      people: members.map((member) => ({ id: member.id, name: member.name })),
      firstProjectKey: active[0]?.key ?? null,
      issues: hits.issues.map((issue) => ({ id: issue.id, key: issue.key, title: issue.title, status: issue.status })),
      pages: hits.pages.map((page) => ({ id: page.id, title: page.title, spaceKey: page.spaceKey })),
    };
  });
}
