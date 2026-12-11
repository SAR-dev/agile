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
import { countIssues, getByKey, listDeletedIssues, listIssues } from "@/lib/issues/read-model";
import { listSavedFilters } from "@/lib/issues/saved-filters";
import type { IssueFilters } from "@/lib/issues/types";
import { getCtx } from "@/lib/permissions/ctx";
import { listComponents } from "@/lib/projects/components";
import { listFields } from "@/lib/projects/fields";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { coerceFieldValue } from "@/lib/search/query";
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
  const projectFields = await listFields(ctx, workspace.id, project.key).catch(() => []);
  const customEquals = Object.entries(filterParams).flatMap(([name, raw]) => {
    if (!name.startsWith("cf_")) return [];
    const field = projectFields.find((row) => row.id === name.slice(3));
    if (!field) return [];
    const coerced = coerceFieldValue(field.kind, raw);
    return coerced.ok ? [{ fieldId: field.id, value: coerced.value }] : [];
  });
  const category = filterParams.category;
  const filters: IssueFilters = {
    search: filterParams.q || undefined,
    openOnly: filterParams.open === "1",
    blockedOnly: filterParams.blocked === "1",
    assigneeId: filterParams.assignee === "me" ? ctx.userId : (filterParams.assignee ?? undefined),
    type: filterParams.type || undefined,
    status: filterParams.status || undefined,
    category: category === "todo" || category === "doing" || category === "done" ? category : undefined,
    sprintId: filterParams.sprint || undefined,
    releaseId: filterParams.release || undefined,
    componentId: filterParams.component || undefined,
    parentId: filterParams.parent || undefined,
    labelIds: filterParams.label ? filterParams.label.split(",").filter(Boolean) : undefined,
    priorities: filterParams.priorities ? filterParams.priorities.split(",").filter(Boolean) : undefined,
    dueFrom: filterParams.dueFrom || undefined,
    dueTo: filterParams.dueTo || undefined,
    dueBefore: filterParams.dueBefore || undefined,
    noDueDate: filterParams.due === "none",
    customEquals: customEquals.length > 0 ? customEquals : undefined,
    limit: 200,
  };

  const [issues, members, labels, releases, components, sprintRows, savedFilters, workspaceStatuses, totalIssues] = await Promise.all([
    listIssues(ctx, workspace.id, project.key, filters),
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
  ]);
  const [t, nav, locale, ti] = await Promise.all([
    getTranslations("issuesPage"),
    getTranslations("nav"),
    getLocale(),
    getTranslations("issues"),
  ]);
  // Parent candidates for the create dialog must not shrink with the active filters.
  const parentSource = Object.keys(filterParams).length === 0 ? issues : await listIssues(ctx, workspace.id, project.key, { limit: 200 });
  const parentOptions = parentSource
    .filter((issue) => issue.typeParentRule === "none")
    .map((issue) => ({ id: issue.id, projectKey: issue.projectKey, number: issue.number, title: issue.title }));

  const rows = issues.map((issue) => ({
    id: issue.id,
    key: issue.key,
    projectKey: issue.projectKey,
    number: issue.number,
    title: issue.title,
    type: issue.type,
    typeName: issue.typeName,
    typeColor: issue.typeColor,
    typeParentRule: issue.typeParentRule,
    status: issue.status,
    statusName: issue.statusName,
    category: issue.category,
    priority: issue.priority,
    assignee: issue.assignee,
    reporter: issue.reporter,
    points: issue.points,
    labels: issue.labels.map(({ id, name, color }) => ({ id, name, color })),
    epicTitle: issue.epicTitle,
    sprintName: issue.sprintName,
    releaseId: issue.releaseId,
    releaseName: issue.releaseName,
    componentId: issue.componentId,
    componentName: issue.componentName,
    updatedAt: formatDate(issue.updatedAt, locale),
    dueDate: issue.dueDate,
    childDone: issue.childDone,
    childTotal: issue.childTotal,
    blocked: issue.blocked,
  }));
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
            <Button asChild variant="secondary" size="sm">
              <Link href={`/w/${ws}/p/${project.key}/issues?deleted=1`}>{ti("trash")}</Link>
            </Button>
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
          selectedDetail={selectedDetail}
          people={people}
          sprints={sprintOptions}
          labels={labels.map(({ id, name, color }) => ({ id, name, color }))}
          releases={releases.filter((release) => release.state !== "archived").map(({ id, name }) => ({ id, name }))}
          components={components.map(({ id, name }) => ({ id, name }))}
          filterParams={filterParams}
          queryText={filterParams.q ?? ""}
          parentOptions={parentOptions}
        />
      </div>
    </>
  );
}
