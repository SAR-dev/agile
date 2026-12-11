import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BurndownChart } from "@/components/board/burndown-chart";
import { type ScopeChange, ScopeChangeList } from "@/components/board/scope-change-list";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { IssueKey } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";
import { StatusLozenge } from "@/components/ui/lozenge";
import { ResultCount } from "@/components/ui/result-count";
import { StatTile } from "@/components/ui/stat-tile";
import { formatDate } from "@/lib/format/date";
import { countIssues, listIssues } from "@/lib/issues/read-model";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { sprintBurndown } from "@/lib/sprints/burndown";
import { getSprintScoped } from "@/lib/sprints/queries";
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
  statusName: string;
  category: StatusCategory;
  blocked: boolean;
};

async function IssueList({ issues, ws, empty }: { issues: ReportIssue[]; ws: string; empty: string }) {
  const t = await getTranslations("sprints");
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
          <span className="font-mono text-xs text-muted-foreground">
            {issue.points === null ? "—" : t("points", { points: String(issue.points) })}
          </span>
          <StatusLozenge category={issue.category} label={issue.statusName} />
        </li>
      ))}
    </ul>
  );
}

export const instant = false;

export default async function SprintReportPage({ params }: Props) {
  const { ws, key, id } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const sprint = await getSprintScoped(ctx, workspace.id, project.key, id);
  if (!sprint) notFound();

  const [issues, projectIssues, sprintIssueTotal] = await Promise.all([
    listIssues(ctx, workspace.id, project.key, { sprintId: sprint.id }),
    listIssues(ctx, workspace.id, project.key),
    countIssues(ctx, workspace.id, project.key, { sprintId: sprint.id }),
  ]);
  const completed = issues.filter((issue) => issue.category === "done");
  const remaining = issues.filter((issue) => issue.category !== "done");
  const carried = projectIssues.filter((issue) => issue.sprintId === null && issue.category !== "done").length;
  const pointsCommitted = issues.reduce((sum, issue) => sum + (issue.points ?? 0), 0);
  const pointsCompleted = completed.reduce((sum, issue) => sum + (issue.points ?? 0), 0);

  const [t, locale] = await Promise.all([getTranslations("sprints"), getLocale()]);
  const scopeChanges: ScopeChange[] = issues.slice(0, 3).map(
    (issue): ScopeChange => ({
      id: `scope-${issue.id}`,
      projectKey: issue.projectKey,
      number: issue.number,
      title: issue.title,
      change: issue.blocked ? "removed" : "added",
      points: issue.points ?? undefined,
      when: issue.blocked ? t("scopeMidSprint") : t("scopeStart"),
    }),
  );
  const burndown = await sprintBurndown(ctx, workspace.id, project.key, sprint.id);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, sprint.name, t("report")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={sprint.name}
          meta={
            <span className="flex flex-wrap items-center gap-x-2">
              <span>
                {formatDate(sprint.startDate, locale)} – {formatDate(sprint.endDate, locale)}
              </span>
              <span>· {sprint.goal}</span>
            </span>
          }
          actions={<SprintReportActions />}
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile label={t("committedPoints")} value={pointsCommitted} hint={t("completedHint", { count: pointsCompleted })} />
          <StatTile label={t("completedIssues")} value={completed.length} hint={t("ofInSprint", { count: issues.length })} />
          <StatTile label={t("notCompleted")} value={remaining.length} hint={t("carriedHint")} />
          <StatTile label={t("carriedOver")} value={carried} hint={t("withoutSprint")} />
        </div>
        <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">{t("burndown")}</h2>
          <BurndownChart data={burndown} />
        </section>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">{t("completedHeading")}</h2>
            <IssueList issues={completed} ws={ws} empty={t("noCompleted")} />
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">{t("notCompletedHeading")}</h2>
            <IssueList issues={remaining} ws={ws} empty={t("allCompleted")} />
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <ArrowRight className="size-4" aria-hidden="true" />
              {t("unfinishedMoves")}
            </p>
          </section>
        </div>
        {sprintIssueTotal > issues.length ? <ResultCount shown={issues.length} total={sprintIssueTotal} /> : null}
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">{t("scopeChanges")}</h2>
          <ScopeChangeList changes={scopeChanges} />
        </section>
      </div>
    </>
  );
}
