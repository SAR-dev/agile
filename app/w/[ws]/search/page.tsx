import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { db } from "@/db/index";
import { aiSettings } from "@/db/schema/ai";
import * as issueService from "@/lib/issues/service";
import { formatDate, parseIssueKey } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { globalSearch } from "@/lib/search/service";
import { formatIssueKey } from "@/lib/utils";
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
  }

  const [hits, projects, spaces, members, aiRow] = await Promise.all([
    globalSearch(ctx, workspace.id, { q, filters, issueLimit: 50, pageLimit: 50 }),
    projectService.listForWorkspace(ctx, workspace.id),
    spaceService.listSpaces(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
    db.select({ enabled: aiSettings.enabled }).from(aiSettings).where(eq(aiSettings.workspaceId, workspace.id)).limit(1),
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
    date: formatDate(page.updatedAt.toISOString()),
  }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="search"
      breadcrumb={[workspace.name, "Search"]}
    >
      <SearchClient
        q={q}
        filters={filters}
        issueResults={issueResults}
        pageResults={pageResults}
        projectOptions={projects.map((project) => ({ value: project.key, label: project.name }))}
        spaceOptions={spaces.map((space) => ({ value: space.key, label: space.name }))}
        peopleOptions={members.map((member) => ({ value: member.id, label: member.name }))}
        aiEnabled={aiRow?.[0]?.enabled ?? false}
        base={`/w/${workspace.slug}`}
      />
    </AppFrame>
  );
}
