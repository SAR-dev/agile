import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BurndownChart } from "@/components/board/lazy-charts";
import { type ScopeChange, ScopeChangeList } from "@/components/board/scope-change-list";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { IssueKey } from "@/components/ui/issue-meta";
import type { StatusCategory } from "@/components/ui/lozenge";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { StatTile } from "@/components/ui/stat-tile";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { sprintBurndown } from "@/lib/sprints/burndown";
import { getSprintScoped } from "@/lib/sprints/queries";
import { sprintReportData } from "@/lib/sprints/report";
import { type SprintScopeEntry, scopeWeight } from "@/lib/sprints/scope";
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
        <li key={issue.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 sm:h-8 sm:flex-nowrap sm:py-0 px-2 text-sm">
          <IssueKey projectKey={issue.projectKey} number={issue.number} className="mr-auto sm:mr-0" />
          <Link
            href={`/w/${ws}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
            className="order-last line-clamp-2 basis-full break-words sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate hover:text-primary hover:underline"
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

  // History-based figures (A1): scope, completions and carryover all come from
  // sprint_issue_history, so issues that completed and later moved still count.
  const report = await sprintReportData(ctx, workspace.id, project.key, sprint.id);
  const [t, tp, locale] = await Promise.all([getTranslations("sprints"), getTranslations("sharedUi.partial"), getLocale()]);

  const entryById = new Map<string, SprintScopeEntry>();
  for (const entry of [...report.completedEntries, ...report.remainingEntries, ...report.removedEntries])
    entryById.set(entry.issueId, entry);
  const toReportIssue = (entry: SprintScopeEntry): ReportIssue => ({
    id: entry.issueId,
    projectKey: entry.projectKey,
    number: entry.number,
    title: entry.title,
    points: scopeWeight(entry),
    statusName: entry.statusName,
    category: entry.category as StatusCategory,
    blocked: entry.blocked,
  });
  const completed = report.completedEntries.map(toReportIssue);
  const remaining = report.remainingEntries.map(toReportIssue);
  const scopeChanges: ScopeChange[] = report.scopeChanges.flatMap((change) => {
    const entry = entryById.get(change.issueId);
    if (!entry) return [];
    return [
      {
        id: `scope-${change.issueId}-${change.change}`,
        projectKey: entry.projectKey,
        number: entry.number,
        title: entry.title,
        change: change.change,
        points: change.points ?? undefined,
        when: formatDate(change.at.toISOString(), locale),
      },
    ];
  });
  const burndown = await sprintBurndown(ctx, workspace.id, project.key, sprint.id, locale);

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
              {report.partialHistory ? <Lozenge>{tp("partialHistory")}</Lozenge> : null}
            </span>
          }
          actions={
            <SprintReportActions
              projectKey={project.key}
              sprintName={sprint.name}
              rows={[
                ...report.completedEntries.map((entry) => ({
                  key: formatIssueKey(entry.projectKey, entry.number),
                  title: entry.title,
                  statusName: entry.statusName,
                  points: scopeWeight(entry),
                  outcome: "completed",
                })),
                ...report.remainingEntries.map((entry) => ({
                  key: formatIssueKey(entry.projectKey, entry.number),
                  title: entry.title,
                  statusName: entry.statusName,
                  points: scopeWeight(entry),
                  outcome: "carried_over",
                })),
                ...report.removedEntries.map((entry) => ({
                  key: formatIssueKey(entry.projectKey, entry.number),
                  title: entry.title,
                  statusName: entry.statusName,
                  points: scopeWeight(entry),
                  outcome: entry.outcome ?? "removed",
                })),
              ]}
            />
          }
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            label={t("committedPoints")}
            value={report.committedPoints}
            hint={t("completedHint", { count: report.completedPoints })}
          />
          <StatTile label={t("completedIssues")} value={report.completedIssues} hint={t("ofInSprint", { count: report.scopeSize })} />
          <StatTile label={t("notCompleted")} value={report.notCompletedIssues} hint={t("carriedHint")} />
          <StatTile label={t("carriedOver")} value={report.carriedOver} hint={t("carriedOverHint")} />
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
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">{t("scopeChanges")}</h2>
          <ScopeChangeList changes={scopeChanges} partialHistory={report.partialHistory} />
        </section>
      </div>
    </>
  );
}
