import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { formatDate, mockApi, parseIssueKey } from "@/lib/mock/api";
import { formatIssueKey } from "@/lib/utils";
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
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();

  const query = await searchParams;
  const q = first(query.q)?.trim() ?? "";
  const filters = {
    project: first(query.project),
    space: first(query.space),
    type: first(query.type),
    status: first(query.status),
    assignee: first(query.assignee),
  };

  if (parseIssueKey(q)) {
    const exact = await mockApi.issue(workspace.id, q);
    if (exact) redirect(`/w/${workspace.slug}/issues/${formatIssueKey(exact.projectKey, exact.number)}`);
  }

  const [issues, pages, projects, spaces, people, aiSettings] = await Promise.all([
    mockApi.issues(workspace.id),
    mockApi.pages(workspace.id),
    mockApi.projects(workspace.id),
    mockApi.spaces(workspace.id),
    mockApi.people(),
    mockApi.aiSettings(workspace.id),
  ]);

  const projectNames = new Map(projects.map((project) => [project.key, project.name] as const));
  const spaceNames = new Map(spaces.map((space) => [space.key, space.name] as const));
  const needle = q.toLowerCase();

  const issueResults = issues
    .filter((issue) => {
      if (filters.project && issue.projectKey !== filters.project) return false;
      if (filters.type && issue.type !== filters.type) return false;
      if (filters.status && issue.status !== filters.status) return false;
      if (filters.assignee && issue.assignee?.id !== filters.assignee) return false;
      if (!needle) return true;
      return [formatIssueKey(issue.projectKey, issue.number), issue.title, issue.description, ...issue.labels]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    })
    .map((issue) => ({
      id: issue.id,
      projectKey: issue.projectKey,
      number: issue.number,
      key: formatIssueKey(issue.projectKey, issue.number),
      title: issue.title,
      snippet: issue.description,
      status: issue.status,
      assignee: issue.assignee ? { id: issue.assignee.id, name: issue.assignee.name } : null,
      projectName: projectNames.get(issue.projectKey) ?? issue.projectKey,
    }));

  const pageResults = pages
    .filter((page) => {
      if (filters.space && page.spaceKey !== filters.space) return false;
      if (!needle) return true;
      return [page.title, page.path, page.snippet, page.content].join(" ").toLowerCase().includes(needle);
    })
    .map((page) => ({
      id: page.id,
      title: page.title,
      spaceKey: page.spaceKey,
      spaceName: spaceNames.get(page.spaceKey) ?? page.spaceKey,
      path: page.path,
      snippet: page.snippet,
      editor: page.lastEditor.name,
      date: formatDate(page.updatedAt),
    }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.initials, role: workspace.role }}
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
        peopleOptions={people.map((person) => ({ value: person.id, label: person.name }))}
        aiEnabled={aiSettings.enabled}
        base={`/w/${workspace.slug}`}
      />
    </AppFrame>
  );
}
