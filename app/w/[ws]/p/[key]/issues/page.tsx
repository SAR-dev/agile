import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { RestoreIssueButton } from "@/components/issues/restore-issue-button";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import { formatDate } from "@/lib/format/date";
import { buildPageFilters, toIssueListRow } from "@/lib/issues/page-filters";
import { countIssues, getByKey, listDeletedIssues, listIssues, listIssuesPage } from "@/lib/issues/read-model";
import { listSavedFilters } from "@/lib/issues/saved-filters";
import { getCtx } from "@/lib/permissions/ctx";
import { listComponents } from "@/lib/projects/components";
import { listFields } from "@/lib/projects/fields";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { formatIssueKey, parseIssueKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { IssuesContent } from "./issues-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export const instant = false;

export default async function IssuesPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());

  // Trash (A12a): archived issues with restore actions, instead of the table.
  if (first(query.deleted) === "1") {
    const [ti, nav, locale] = await Promise.all([getTranslations("issues"), getTranslations("nav"), getLocale()]);
    const deleted = await listDeletedIssues(ctx, workspace.id, project.key);
    return (
      <>
        <ShellBreadcrumb items={[workspace.name, project.key, nav("issues"), ti("trash")]} />
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
          <PageHeader
            title={ti("trash")}
            meta={deleted.length}
            actions={
              <Button asChild variant="secondary" size="sm">
                <Link href={`/w/${ws}/p/${project.key}/issues`}>{nav("issues")}</Link>
              </Button>
            }
          />
          {deleted.length === 0 ? (
            <EmptyState title={ti("trashEmpty")} />
          ) : (
            <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {deleted.map((issue) => (
                <div key={issue.id} className="flex h-8 items-center gap-2 px-2 text-sm">
                  <IssueKey projectKey={issue.projectKey} number={issue.number} />
                  <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                  <StatusLozenge category={issue.category} label={issue.statusName} />
                  <span className="hidden text-xs text-muted-foreground sm:inline">{formatDate(issue.updatedAt, locale)}</span>
                  <RestoreIssueButton workspaceId={workspace.id} issueKey={issue.key} />
                </div>
              ))}
            </div>
          )}
        </div>
      </>
    );
  }

  // Structured filters arrive as URL params (chips toggle them); execution is
  // server-side through the shared filter model in read-model.
  const filterParams: Record<string, string> = {};
  for (const [name, value] of Object.entries(query)) {
    if (name === "selected") continue;
    const text = first(value);
    if (text) filterParams[name] = text;
  }
  const { filters } = await buildPageFilters(ctx, workspace.id, project.key, filterParams);

  const [
    issuePage,
    members,
    labels,
    releases,
    components,
    sprintRows,
    savedFilters,
    workspaceStatuses,
    totalIssues,
    projectFields,
    triageCount,
  ] = await Promise.all([
    listIssuesPage(ctx, workspace.id, project.key, { ...filters, limit: 50 }),
    workspaceService.listMembers(ctx, ws),
    projectService.listLabels(ctx, workspace.id, project.key),
    listReleases(ctx, workspace.id, project.key),
    listComponents(ctx, workspace.id, project.key),
    db
      .select({ id: sprints.id, name: sprints.name, state: sprints.state })
      .from(sprints)
      .where(eq(sprints.projectId, project.id))
      .orderBy(sprints.name),
    listSavedFilters(ctx, workspace.id, project.id),
    listStatuses(ctx, workspace.id),
    countIssues(ctx, workspace.id, project.key, filters),
    listFields(ctx, workspace.id, project.key).catch(() => []),
    project.triageEnabled ? countIssues(ctx, workspace.id, project.key, { inTriage: true, triageSnoozed: "visible" }) : Promise.resolve(0),
  ]);
  const [t, nav, locale, ti] = await Promise.all([
    getTranslations("issuesPage"),
    getTranslations("nav"),
    getLocale(),
    getTranslations("issues"),
  ]);
  const issues = issuePage.items;
  // Parent candidates for the create dialog must not shrink with the active filters.
  const parentSource = Object.keys(filterParams).length === 0 ? issues : await listIssues(ctx, workspace.id, project.key, { limit: 200 });
  const parentOptions = parentSource
    .filter((issue) => issue.typeParentRule === "none")
    .map((issue) => ({ id: issue.id, projectKey: issue.projectKey, number: issue.number, title: issue.title }));

  const rows = issues.map((issue) => toIssueListRow(issue, locale));
  const people = members.map((member) => ({ id: member.id, name: member.name }));
  const sprintOptions = sprintRows.map((sprint) => ({
    id: sprint.id,
    name: sprint.name,
    state: sprint.state,
  }));
  const selectedParam = first(query.selected);
  const parsed = selectedParam ? parseIssueKey(selectedParam) : null;
  const selectedDetail = parsed
    ? await getByKey(ctx, workspace.id, formatIssueKey(parsed.projectKey, parsed.number)).catch(() => null)
    : null;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("issues")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={nav("issues")}
          meta={t("meta", { count: rows.length, key: project.key })}
          actions={
            <>
              {project.triageEnabled ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/w/${ws}/p/${project.key}/triage`}>{ti("triageLink", { count: triageCount })}</Link>
                </Button>
              ) : null}
              <Button asChild variant="secondary" size="sm">
                <Link href={`/w/${ws}/p/${project.key}/issues?deleted=1`}>{ti("trash")}</Link>
              </Button>
            </>
          }
        />
        <IssuesContent
          workspaceId={workspace.id}
          projectId={project.id}
          projectKey={project.key}
          initialSavedFilters={savedFilters}
          statuses={workspaceStatuses}
          rows={rows}
          totalIssues={totalIssues}
          initialNextCursor={issuePage.nextCursor}
          initialSort={filters.sort ?? "updated"}
          selectedDetail={selectedDetail}
          people={people}
          sprints={sprintOptions}
          labels={labels.map(({ id, name, color }) => ({ id, name, color }))}
          releases={releases.filter((release) => release.state !== "archived").map(({ id, name }) => ({ id, name }))}
          components={components.map(({ id, name }) => ({ id, name }))}
          fields={projectFields.map((field) => ({ id: field.id, label: field.label, kind: field.kind, options: field.options }))}
          filterParams={filterParams}
          queryText={filterParams.q ?? ""}
          parentOptions={parentOptions}
        />
      </div>
    </>
  );
}
