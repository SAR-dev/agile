import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AiPreviewCard } from "@/components/ai/ai-preview-card";
import { BurndownChart, type BurndownPoint } from "@/components/board/burndown-chart";
import { type ScopeChange, ScopeChangeList } from "@/components/board/scope-change-list";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { IssueKey } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import { StatTile } from "@/components/ui/stat-tile";
import { formatDate, mockApi } from "@/lib/mock/api";
import type { Issue } from "@/lib/mock/types";
import { formatIssueKey } from "@/lib/utils";
import { SprintReportActions } from "./sprint-report-actions-client";

type Props = { params: Promise<{ ws: string; key: string; id: string }> };

function IssueList({ issues, ws, empty }: { issues: Issue[]; ws: string; empty: string }) {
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
function buildBurndown(committed: number, completed: number, startsOn: string, endsOn: string, state: string): BurndownPoint[] {
  const days: string[] = [];
  for (let d = new Date(`${startsOn}T00:00:00Z`); d <= new Date(`${endsOn}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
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
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const project = await mockApi.project(workspace.id, key);
  if (!project) notFound();
  const sprint = project.sprints.find((item) => item.id === id);
  if (!sprint) notFound();

  const allIssues = await mockApi.issues(workspace.id, project.key);
  const issues = allIssues.filter((issue) => issue.sprintId === sprint.id);
  const completed = issues.filter((issue) => issue.status === "done");
  const remaining = issues.filter((issue) => issue.status !== "done");
  const carried = allIssues.filter(
    (issue) => issue.sprintId !== sprint.id && issue.createdAt.slice(0, 10) <= sprint.endsOn && issue.status !== "done",
  ).length;
  const scopeChanges: ScopeChange[] = issues.slice(0, 3).map(
    (issue): ScopeChange => ({
      id: `scope-${issue.id}`,
      projectKey: issue.projectKey,
      number: issue.number,
      title: issue.title,
      change: issue.blocked ? "removed" : "added",
      points: issue.points,
      when: issue.blocked ? "Mid-sprint" : "Start",
    }),
  );
  const burndown = buildBurndown(sprint.pointsCommitted, sprint.pointsCompleted, sprint.startsOn, sprint.endsOn, sprint.state);
  const summary = `${sprint.name} delivered ${sprint.pointsCompleted} of ${sprint.pointsCommitted} committed points across ${completed.length} completed issues. ${remaining.length} issues remain open; the team carried ${carried} into the backlog.`;

  return (
    <AppFrame
      workspace={workspace}
      section="sprint-report"
      breadcrumb={[workspace.name, project.key, sprint.name, "Report"]}
      projectKey={project.key}
    >
      <div className="flex flex-col gap-4 p-5">
        <PageHeader
          title={sprint.name}
          meta={
            <span className="flex flex-wrap items-center gap-x-2">
              <span>
                {formatDate(sprint.startsOn)} – {formatDate(sprint.endsOn)}
              </span>
              <span>· {sprint.goal}</span>
            </span>
          }
          actions={<SprintReportActions />}
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label="Committed points" value={sprint.pointsCommitted} hint={`${sprint.pointsCompleted} completed`} />
          <StatTile label="Completed issues" value={completed.length} hint={`of ${issues.length} in sprint`} />
          <StatTile label="Not completed" value={remaining.length} hint="carried to backlog or next sprint" />
          <StatTile label="Carried over" value={carried} hint="issues without a sprint" />
        </div>
        <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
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
    </AppFrame>
  );
}
