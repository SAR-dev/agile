import { ExternalLink, ListFilter } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { EpicRow } from "@/components/board/epic-row";
import { PersonLink } from "@/components/people/person-link";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey } from "@/components/ui/issue-meta";
import { ResultCount } from "@/components/ui/result-count";
import { countIssues, listIssues } from "@/lib/issues/read-model";
import type { IssueSummary } from "@/lib/issues/types";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { formatIssueKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import type { IssueView } from "../backlog/backlog-client";
import { CreateEpicButton } from "./epics-client";

type Props = { params: Promise<{ ws: string; key: string }> };

function row(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function count(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value) || 0;
  return 0;
}

/** Normalize a service row into the plain shape the epic rows render. */
function toView(issue: IssueSummary, labels: { untitled: string; unassigned: string }): IssueView {
  const r = row(issue);
  const a = row(r.assignee);
  const keyMatch = /^([A-Z][A-Z0-9]{1,9})-(\d+)$/.exec(str(r.key));
  const assigneeId = str(a.id) || str(r.assigneeId);
  const priority = str(r.priority);
  return {
    id: str(r.id),
    projectKey: str(r.projectKey) || keyMatch?.[1] || "",
    number: count(r.number) || Number(keyMatch?.[2] ?? 0),
    title: str(r.title, labels.untitled),
    type: issue.type,
    typeName: issue.typeName,
    typeColor: issue.typeColor,
    typeParentRule: issue.typeParentRule,
    status: issue.status,
    statusName: issue.statusName,
    category: issue.category,
    priority: priority === "highest" || priority === "high" || priority === "low" ? priority : "medium",
    assignee: assigneeId ? { id: assigneeId, name: str(a.name, str(r.assigneeName, labels.unassigned)) } : null,
    points: count(r.estimate ?? r.points),
    labels: [],
    epicTitle: str(r.epicTitle) || str(row(r.epic).title) || str(r.epic),
    sprintId: str(r.sprintId) || null,
    rank: typeof r.rank === "string" ? r.rank : null,
    updatedAt: issue.updatedAt,
    blocked: r.blocked === true || count(r.blockedBy ?? r.blockedByCount) > 0,
  };
}

export const instant = false;

export default async function EpicsPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [t, nav, tc, ti] = await Promise.all([
    getTranslations("epics"),
    getTranslations("nav"),
    getTranslations("common"),
    getTranslations("issues"),
  ]);
  const [issueRows, totalIssues] = await Promise.all([
    listIssues(ctx, workspace.id, project.key, { limit: 200 }),
    countIssues(ctx, workspace.id, project.key),
  ]);
  const issues = issueRows.map((issue) => toView(issue, { untitled: tc("untitled"), unassigned: ti("unassigned") }));

  // Real epics (A1): issues that actually have direct children, keyed by the
  // epic issue itself — no title grouping, no invented numbers, and points are
  // summed child estimates (read-model stats), not child counts.
  const childrenByParent = new Map<string, IssueView[]>();
  issueRows.forEach((row, index) => {
    if (!row.parentId) return;
    const view = issues[index];
    if (view) childrenByParent.set(row.parentId, [...(childrenByParent.get(row.parentId) ?? []), view]);
  });
  const epics = issueRows
    .filter((issue) => issue.childTotal > 0)
    .map((epic) => ({
      id: epic.id,
      title: epic.title || tc("untitled"),
      number: epic.number,
      owner: epic.assignee,
      childDone: epic.childDone,
      childTotal: epic.childTotal,
      childPoints: epic.childPoints,
      childDonePoints: epic.childDonePoints,
      children: childrenByParent.get(epic.id) ?? [],
    }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("epics")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={nav("epics")}
          meta={t("epicCount", { count: epics.length })}
          actions={<CreateEpicButton workspaceId={workspace.id} projectKey={project.key} />}
        />
        {epics.length === 0 ? (
          <EmptyState title={t("empty")} action={<CreateEpicButton workspaceId={workspace.id} projectKey={project.key} />} />
        ) : (
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
            {epics.map((epic) => (
              <div key={epic.id} className="flex flex-col gap-1 p-2">
                <EpicRow
                  projectKey={project.key}
                  number={epic.number}
                  title={epic.title}
                  issueCount={epic.childTotal}
                  points={epic.childPoints}
                  completedPoints={epic.childDonePoints}
                >
                  {epic.children.map((issue) => (
                    <Link
                      key={issue.id}
                      href={`/w/${ws}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
                      className="flex h-8 items-center gap-2 rounded-md px-1 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
                    >
                      <IssueKey projectKey={issue.projectKey} number={issue.number} />
                      <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                      <ExternalLink className="size-4 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  ))}
                </EpicRow>
                <div className="flex flex-wrap items-center gap-2 pl-9">
                  {epic.owner ? (
                    <PersonLink id={epic.owner.id} className="inline-flex min-w-0 items-center gap-2">
                      <UserAvatar id={epic.owner.id} name={epic.owner.name} src={epic.owner.avatarUrl} className="size-5" />
                    </PersonLink>
                  ) : null}
                  <ListFilter className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="text-xs text-muted-foreground">
                    {t("childrenDone", { done: epic.childDone, total: epic.childTotal })}
                  </span>
                  <Button asChild variant="link" size="sm">
                    <Link href={`/w/${ws}/p/${project.key}/board?epic=${encodeURIComponent(epic.title)}`}>{nav("board")}</Link>
                  </Button>
                  <Button asChild variant="link" size="sm">
                    <Link href={`/w/${ws}/p/${project.key}/backlog?epic=${encodeURIComponent(epic.title)}`}>{nav("backlog")}</Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        {totalIssues > issues.length ? <ResultCount shown={issues.length} total={totalIssues} /> : null}
      </div>
    </>
  );
}
