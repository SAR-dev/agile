import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { formatDate } from "@/lib/format/date";
import { resolveImportedKey } from "@/lib/import/old-keys";
import * as issueService from "@/lib/issues/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { globalSearch } from "@/lib/search/service";
import { formatIssueKey, parseIssueKey } from "@/lib/utils";
import * as spaceService from "@/lib/wiki/service";
import * as workspaceService from "@/lib/workspaces/service";
import { SearchClient } from "./search-client";

type SearchParams = {
  q?: string | string[];
  project?: string | string[];
  space?: string | string[];
  type?: string | string[];
  status?: string | string[];
  assignee?: string | string[];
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

  // An exact issue key (`ENG-42`) jumps straight to the issue.
  if (parseIssueKey(q)) {
    const exact = await issueService.getByKey(ctx, workspace.id, q).catch(() => null);
    if (exact) redirect(`/w/${workspace.slug}/issues/${formatIssueKey(exact.projectKey, exact.number)}`);
    // An old Jira key from a migration resolves to the imported issue.
    const imported = await resolveImportedKey(workspace.id, q);
    if (imported) redirect(`/w/${workspace.slug}/issues/${imported}`);
  }

  const [hits, projects, spaces, members] = await Promise.all([
    globalSearch(ctx, workspace.id, { q, filters, issueLimit: 50, pageLimit: 50 }),
    projectService.listForWorkspace(ctx, workspace.id),
    spaceService.listSpaces(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
  ]);

  const issueResults = hits.issues.map((issue) => ({
    id: issue.id,
    projectKey: issue.projectKey,
    number: issue.number,
    key: issue.key,
    title: issue.title,
    snippet: issue.snippet,
    status: issue.status,
    assignee: issue.assignee,
    projectName: issue.projectName,
  }));

  const pageResults = hits.pages.map((page) => ({
    id: page.id,
    title: page.title,
    spaceKey: page.spaceKey,
    spaceName: page.spaceName,
    path: page.path,
    snippet: page.snippet,
    editor: page.editor ?? "—",
    date: formatDate(page.updatedAt.toISOString(), locale),
  }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("search")]} />
      <SearchClient
        q={q}
        filters={filters}
        issueResults={issueResults}
        pageResults={pageResults}
        projectOptions={projects.map((project) => ({ value: project.key, label: project.name }))}
        spaceOptions={spaces.map((space) => ({ value: space.key, label: space.name }))}
        peopleOptions={members.map((member) => ({ value: member.id, label: member.name }))}
        base={`/w/${workspace.slug}`}
      />
    </>
  );
}
