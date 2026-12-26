import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { formatDate } from "@/lib/format/date";
import { resolveImportedKey } from "@/lib/import/old-keys";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { globalSearch } from "@/lib/search/service";
import { firstValues } from "@/lib/search-params";
import { getByKey } from "@/lib/tickets/read-model";
import { listSavedFilters } from "@/lib/tickets/saved-filters";
import { formatTicketKey, parseTicketKey } from "@/lib/utils";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { SearchClient } from "./search-client";

type SearchParams = {
  q?: string | string[];
  project?: string | string[];
  space?: string | string[];
  type?: string | string[];
  status?: string | string[];
  assignee?: string | string[];
  sort?: string | string[];
};

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export const instant = false;

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [nav, locale] = await Promise.all([getTranslations("nav"), getLocale()]);

  const query = await searchParams;
  const q = first(query.q)?.trim() ?? "";
  const filters = {
    project: first(query.project),
    space: first(query.space),
    type: first(query.type),
    status: first(query.status),
    assignee: first(query.assignee),
  };

  // An exact ticket key (`ENG-42`) jumps straight to the ticket.
  if (parseTicketKey(q)) {
    const exact = await getByKey(ctx, workspace.id, q).catch(() => null);
    if (exact) redirect(`/w/${workspace.slug}/tickets/${formatTicketKey(exact.projectKey, exact.number)}`);
    // An old Jira key from a migration resolves to the imported ticket.
    const imported = await resolveImportedKey(workspace.id, q);
    if (imported) redirect(`/w/${workspace.slug}/tickets/${imported}`);
  }

  const sortParam = first(query.sort);
  const sort =
    sortParam === "updated" || sortParam === "created" || sortParam === "due" || sortParam === "priority" ? sortParam : "relevance";
  const [hits, projects, spaces, members, workspaceStatuses, savedViews] = await Promise.all([
    globalSearch(ctx, workspace.id, { q, filters, ticketLimit: 50, pageLimit: 50, sort }),
    projectService.listForWorkspace(ctx, workspace.id),
    listSpaces(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
    listStatuses(ctx, workspace.id),
    listSavedFilters(ctx, workspace.id, null).catch(() => []),
  ]);

  const ticketResults = hits.tickets.map((ticket) => ({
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
  }));

  const meetingResults = hits.meetings.map((meeting) => ({
    id: meeting.id,
    title: meeting.title,
    meetingDate: meeting.meetingDate,
    startsAt: meeting.startsAt,
    projectKey: meeting.projectKey,
    projectName: meeting.projectName,
    snippet: meeting.snippet,
    snippetParts: meeting.snippetParts,
  }));

  const pageResults = hits.pages.map((page) => ({
    id: page.id,
    title: page.title,
    spaceKey: page.spaceKey,
    spaceName: page.spaceName,
    path: page.path,
    snippet: page.snippet,
    snippetParts: page.snippetParts,
    editor: page.editor ?? "—",
    date: formatDate(page.updatedAt.toISOString(), locale),
    verificationState: page.verificationState,
  }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("search")]} />
      <SearchClient
        ws={workspace.slug}
        workspaceId={workspace.id}
        q={q}
        sort={sort}
        nextTicketCursor={hits.nextTicketCursor}
        filters={filters}
        ticketResults={ticketResults}
        pageResults={pageResults}
        meetingResults={meetingResults}
        ticketTotal={hits.ticketTotal}
        pageTotal={hits.pageTotal}
        projectOptions={projects.map((project) => ({ value: project.key, label: `${project.key}-${project.name}` }))}
        spaceOptions={spaces.map((space) => ({ value: space.key, label: space.name }))}
        peopleOptions={members.map((member) => ({ value: member.id, label: member.name }))}
        statusOptions={workspaceStatuses.map((status) => ({ value: status.key, label: status.name }))}
        savedViews={savedViews.map((view) => ({ id: view.id, name: view.label, mine: view.mine, params: firstValues(view.params) }))}
        base={`/w/${workspace.slug}`}
      />
    </>
  );
}
