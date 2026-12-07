import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AiPreviewCard } from "@/components/ai/ai-preview-card";
import { BurndownChart, type BurndownPoint } from "@/components/board/burndown-chart";
import { type ScopeChange, ScopeChangeList } from "@/components/board/scope-change-list";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { IssueKey } from "@/components/ui/issue-meta";
import type { StatusKey } from "@/components/ui/lozenge";
import { StatusLozenge } from "@/components/ui/lozenge";
import { StatTile } from "@/components/ui/stat-tile";
import { formatDate } from "@/lib/format/date";
import * as issueService from "@/lib/issues/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as sprintService from "@/lib/sprints/service";
import { formatIssueKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import { SprintReportActions } from "./sprint-report-actions-client";

type Props = { params: Promise<{ ws: string; key: string; id: string }> };

/** The subset of an issue row this report renders. */
type ReportIssue = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  points: number | null;
  status: StatusKey;
  blocked: boolean;
};

function IssueList({ issues, ws, empty }: { issues: ReportIssue[]; ws: string; empty: string }) {
  if (issues.length === 0) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {issues.map((issue) => (
        <li key={issue.id} className="flex h-8 items-center gap-2 px-2 text-sm">
          <IssueKey projectKey={issue.projectKey} number={issue.number} />
          <Link
            href={`/w/${ws}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
            className="min-w-0 flex-1 truncate hover:text-primary hover:underline"
          >
            {issue.title}
          </Link>
          <span className="font-mono text-xs text-muted-foreground">{issue.points} pts</span>
          <StatusLozenge status={issue.status} />
        </li>
      ))}
    </ul>
  );
}

/** Weekday labels (Dec 1, Dec 2, ...) with a linear ideal line; actual stops at today's remaining work. */
function buildBurndown(
  committed: number,
  completed: number,
  startDate: string | null,
  endDate: string | null,
  state: string,
): BurndownPoint[] {
  if (!startDate || !endDate) return [];
  const days: string[] = [];
  for (let d = new Date(`${startDate}T00:00:00Z`); d <= new Date(`${endDate}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days.push(d.toISOString().slice(0, 10));
  }
  const elapsed = state === "completed" ? days.length : state === "active" ? Math.max(1, Math.ceil(days.length / 2)) : 0;
  return days.map((day, index) => ({
    day: formatDate(day),
    ideal: Math.round(committed * (1 - index / Math.max(1, days.length - 1)) * 10) / 10,
    actual: index < elapsed ? Math.round((committed - (completed * index) / Math.max(1, elapsed - 1)) * 10) / 10 : null,
  }));
}

export const instant = false;

export default async function SprintReportPage({ params }: Props) {
  const { ws, key, id } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const sprint = await sprintService.getSprintScoped(ctx, workspace.id, project.key, id);
  if (!sprint) notFound();

  const [issues, projectIssues] = await Promise.all([
    issueService.listIssues(ctx, workspace.id, project.key, { sprintId: sprint.id }),
    issueService.listIssues(ctx, workspace.id, project.key),
  ]);
  const completed = issues.filter((issue) => issue.status === "done");
  const remaining = issues.filter((issue) => issue.status !== "done");
  const carried = projectIssues.filter((issue) => issue.sprintId === null && issue.status !== "done").length;
  const pointsCommitted = issues.reduce((sum, issue) => sum + (issue.points ?? 0), 0);
  const pointsCompleted = completed.reduce((sum, issue) => sum + (issue.points ?? 0), 0);

  const scopeChanges: ScopeChange[] = issues.slice(0, 3).map(
    (issue): ScopeChange => ({
      id: `scope-${issue.id}`,
      projectKey: issue.projectKey,
      number: issue.number,
      title: issue.title,
      change: issue.blocked ? "removed" : "added",
      points: issue.points ?? undefined,
      when: issue.blocked ? "Mid-sprint" : "Start",
    }),
  );
  const burndown = buildBurndown(pointsCommitted, pointsCompleted, sprint.startDate, sprint.endDate, sprint.state);
  const summary = `${sprint.name} delivered ${pointsCompleted} of ${pointsCommitted} committed points across ${completed.length} completed issues. ${remaining.length} issues remain open; the team carried ${carried} into the backlog.`;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, sprint.name, "Report"]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={sprint.name}
          meta={
            <span className="flex flex-wrap items-center gap-x-2">
              <span>
                {formatDate(sprint.startDate)} – {formatDate(sprint.endDate)}
              </span>
              <span>· {sprint.goal}</span>
            </span>
          }
          actions={<SprintReportActions />}
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Committed points" value={pointsCommitted} hint={`${pointsCompleted} completed`} />
          <StatTile label="Completed issues" value={completed.length} hint={`of ${issues.length} in sprint`} />
          <StatTile label="Not completed" value={remaining.length} hint="carried to backlog or next sprint" />
          <StatTile label="Carried over" value={carried} hint="issues without a sprint" />
        </div>
        <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">Burndown</h2>
          <BurndownChart data={burndown} />
        </section>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Completed</h2>
            <IssueList issues={completed} ws={ws} empty="No issues completed in this sprint." />
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Not completed</h2>
            <IssueList issues={remaining} ws={ws} empty="Everything in this sprint was completed." />
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <ArrowRight className="size-4" aria-hidden="true" />
              Unfinished work moves to the backlog or the next sprint.
            </p>
          </section>
        </div>
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">Scope changes</h2>
          <ScopeChangeList changes={scopeChanges} />
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">AI summary</h2>
          <AiPreviewCard text={summary} title="Sprint retrospective draft" />
        </section>
      </div>
    </>
  );
}
