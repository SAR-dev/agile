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
import { formatDate } from "@/lib/format/date";
import { buildPageFilters, findParentKey, toIssueListRow } from "@/lib/issues/page-filters";
import { countIssues, listDeletedIssues, listIssues, listIssuesPage } from "@/lib/issues/read-model";
import { listSavedFilters } from "@/lib/issues/saved-filters";
import { getCtx } from "@/lib/permissions/ctx";
import { listComponents } from "@/lib/projects/components";
import { listFields } from "@/lib/projects/fields";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { firstParam, firstValues, searchParamsToRecord } from "@/lib/search-params";
import { listForProject } from "@/lib/sprints/queries";
import { formatIssueKey, parseIssueKey } from "@/lib/utils";
import { listTypes } from "@/lib/workspaces/issue-types";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { IssuesContent } from "./issues-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export const instant = false;

export default async function IssuesPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());

  // Trash (A12a): archived issues with restore actions, instead of the table.
  if (firstParam(query.deleted) === "1") {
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
                <div key={issue.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 sm:h-8 sm:flex-nowrap sm:py-0 px-2 text-sm">
                  <IssueKey projectKey={issue.projectKey} number={issue.number} className="mr-auto sm:mr-0" />
                  <span className="order-last line-clamp-2 basis-full break-words sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate">
                    {issue.title}
                  </span>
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
  const filterParams = searchParamsToRecord(query);
  const { filters } = await buildPageFilters(ctx, workspace.id, project.key, filterParams, { jql: true });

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
    types,
    parentKey,
  ] = await Promise.all([
    listIssuesPage(ctx, workspace.id, project.key, { ...filters, limit: 50 }),
    workspaceService.listMembers(ctx, ws),
    projectService.listLabels(ctx, workspace.id, project.key),
    listReleases(ctx, workspace.id, project.key),
    listComponents(ctx, workspace.id, project.key),
    listForProject(ctx, workspace.id, project.key),
    listSavedFilters(ctx, workspace.id, project.id),
    listStatuses(ctx, workspace.id, { includeArchived: true }),
    countIssues(ctx, workspace.id, project.key, filters),
    listFields(ctx, workspace.id, project.key).catch(() => []),
    project.triageEnabled ? countIssues(ctx, workspace.id, project.key, { inTriage: true, triageSnoozed: "visible" }) : Promise.resolve(0),
    listTypes(ctx, workspace.id, { includeArchived: true }),
    filterParams.parent ? findParentKey(ctx, workspace.id, project.key, filterParams.parent) : null,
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
  const selectedParam = firstParam(query.selected);
  const parsed = selectedParam ? parseIssueKey(selectedParam) : null;
  // Format-only validation: the sheet fetches and authorizes the issue itself.
  const initialSelectedKey = parsed ? formatIssueKey(parsed.projectKey, parsed.number) : null;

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
          // The list's filters are single-choice: a multi-value board view applies its first value.
          initialSavedFilters={savedFilters.map((saved) => ({ ...saved, params: firstValues(saved.params) }))}
          statuses={workspaceStatuses.filter((status) => !status.archived)}
          filterSources={{
            statuses: workspaceStatuses.map(({ key, name, archived }) => ({ id: key, name, archived })),
            types: types.map(({ key, name, archived }) => ({ id: key, name, archived })),
            releases: releases.map(({ id, name, state }) => ({ id, name, archived: state === "archived" })),
            parentKey,
          }}
          rows={rows}
          totalIssues={totalIssues}
          initialNextCursor={issuePage.nextCursor}
          initialSort={filters.sort ?? "updated"}
          workspaceSlug={ws}
          initialSelectedKey={initialSelectedKey}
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
