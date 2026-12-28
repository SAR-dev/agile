"use server";

import type { ActionResult } from "@/lib/action-result";
import * as projectService from "@/lib/projects/service";
import { paletteSearchSchema, searchPageSchema } from "@/lib/search/schemas";
import { globalSearch, type PaletteData } from "@/lib/search/service";
import * as workspaceService from "@/lib/workspaces/service";
import { requireCtx, runAction } from "./_result";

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
      globalSearch(ctx, workspace.id, {
        q: data.q,
        ticketLimit: 6,
        pageLimit: 6,
        meetingLimit: 6,
        includeCounts: false,
        includeSnippets: false,
      }),
      projectService.listForWorkspace(ctx, workspace.id),
      workspaceService.listMembers(ctx, workspace.slug),
    ]);
    const active = projects.filter((project) => project.archivedAt === null);
    return {
      workspaceId: workspace.id,
      projects: active.map((project) => ({ id: project.id, key: project.key, name: project.name, iconKey: project.iconKey })),
      people: members.map((member) => ({ id: member.id, name: member.name, deactivated: member.deactivatedAt !== null })),
      firstProjectKey: active[0]?.key ?? null,
      tickets: hits.tickets.map((ticket) => ({ id: ticket.id, key: ticket.key, title: ticket.title, status: ticket.status })),
      pages: hits.pages.map((page) => ({ id: page.id, title: page.title, spaceKey: page.spaceKey })),
      meetings: hits.meetings.map((meeting) => ({
        id: meeting.id,
        title: meeting.title,
        projectKey: meeting.projectKey,
        meetingDate: meeting.meetingDate,
      })),
    };
  });
}

export type SearchPageResult = {
  tickets: {
    id: string;
    projectKey: string;
    number: number;
    key: string;
    title: string;
    snippet: string;
    snippetParts: import("@/lib/search/snippet").SnippetPart[];
    status: string;
    statusName: string;
    category: import("@/lib/workspaces/statuses").StatusCategory;
    assignee: { id: string; name: string } | null;
    projectName: string;
  }[];
  nextTicketCursor: string | null;
  ticketTotal: number;
};

/** Next cursor page of ticket hits for the search page load-more (A2b). */
export async function searchTicketsPageAction(input: unknown): Promise<ActionResult<SearchPageResult>> {
  return runAction(async () => {
    const data = searchPageSchema.parse(input);
    const ctx = await requireCtx();
    const workspace = await workspaceService.getBySlugScoped(ctx, data.ws);
    const hits = await globalSearch(ctx, workspace.id, {
      q: data.q,
      filters: data.filters,
      ticketLimit: 50,
      sort: data.sort,
      cursor: data.cursor ?? undefined,
    });
    return {
      tickets: hits.tickets.map((ticket) => ({
        id: ticket.id,
        projectKey: ticket.projectKey,
        number: ticket.number,
        key: ticket.key,
        title: ticket.title,
        snippet: ticket.snippet,
        snippetParts: ticket.snippetParts,
        status: ticket.status,
        statusName: ticket.statusName,
        category: ticket.category,
        assignee: ticket.assignee,
        projectName: ticket.projectName,
      })),
      nextTicketCursor: hits.nextTicketCursor,
      ticketTotal: hits.ticketTotal,
    };
  });
}
