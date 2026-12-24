import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BurndownChart } from "@/components/board/lazy-charts";
import { type ScopeChange, ScopeChangeList } from "@/components/board/scope-change-list";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import type { StatusCategory } from "@/components/ui/lozenge";
import { Lozenge, StatusLozenge } from "@/components/ui/lozenge";
import { StatTile } from "@/components/ui/stat-tile";
import { TicketKey } from "@/components/ui/ticket-meta";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { sprintBurndown } from "@/lib/sprints/burndown";
import { getSprintScoped } from "@/lib/sprints/queries";
import { sprintReportData } from "@/lib/sprints/report";
import { type SprintScopeEntry, scopeWeight } from "@/lib/sprints/scope";
import { formatTicketKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import { SprintReportActions } from "./sprint-report-actions-client";

type Props = { params: Promise<{ ws: string; key: string; id: string }> };

/** The subset of an ticket row this report renders. */
type ReportTicket = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  points: number | null;
  statusName: string;
  category: StatusCategory;
  blocked: boolean;
};

async function TicketList({ tickets, ws, empty }: { tickets: ReportTicket[]; ws: string; empty: string }) {
  const t = await getTranslations("sprints");
  if (tickets.length === 0) return <p className="py-2 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-border rounded-lg border border-border">
      {tickets.map((ticket) => (
        <li key={ticket.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 sm:h-8 sm:flex-nowrap sm:py-0 px-2 text-sm">
          <TicketKey projectKey={ticket.projectKey} number={ticket.number} className="mr-auto sm:mr-0" />
          <Link
            href={`/w/${ws}/tickets/${formatTicketKey(ticket.projectKey, ticket.number)}`}
            className="order-last line-clamp-2 basis-full break-words sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate hover:text-primary hover:underline"
          >
            {ticket.title}
          </Link>
          <span className="font-mono text-xs text-muted-foreground">
            {ticket.points === null ? "—" : t("points", { points: String(ticket.points) })}
          </span>
          <StatusLozenge category={ticket.category} label={ticket.statusName} />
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
  // sprint_ticket_history, so tickets that completed and later moved still count.
  const report = await sprintReportData(ctx, workspace.id, project.key, sprint.id);
  const [t, tp, locale] = await Promise.all([getTranslations("sprints"), getTranslations("sharedUi.partial"), getLocale()]);

  const entryById = new Map<string, SprintScopeEntry>();
  for (const entry of [...report.completedEntries, ...report.remainingEntries, ...report.removedEntries])
    entryById.set(entry.ticketId, entry);
  const toReportTicket = (entry: SprintScopeEntry): ReportTicket => ({
    id: entry.ticketId,
    projectKey: entry.projectKey,
    number: entry.number,
    title: entry.title,
    points: scopeWeight(entry),
    statusName: entry.statusName,
    category: entry.category as StatusCategory,
    blocked: entry.blocked,
  });
  const completed = report.completedEntries.map(toReportTicket);
  const remaining = report.remainingEntries.map(toReportTicket);
  const scopeChanges: ScopeChange[] = report.scopeChanges.flatMap((change) => {
    const entry = entryById.get(change.ticketId);
    if (!entry) return [];
    return [
      {
        id: `scope-${change.ticketId}-${change.change}`,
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
                  key: formatTicketKey(entry.projectKey, entry.number),
                  title: entry.title,
                  statusName: entry.statusName,
                  points: scopeWeight(entry),
                  outcome: "completed",
                })),
                ...report.remainingEntries.map((entry) => ({
                  key: formatTicketKey(entry.projectKey, entry.number),
                  title: entry.title,
                  statusName: entry.statusName,
                  points: scopeWeight(entry),
                  outcome: "carried_over",
                })),
                ...report.removedEntries.map((entry) => ({
                  key: formatTicketKey(entry.projectKey, entry.number),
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
          <StatTile label={t("completedTickets")} value={report.completedTickets} hint={t("ofInSprint", { count: report.scopeSize })} />
          <StatTile label={t("notCompleted")} value={report.notCompletedTickets} hint={t("carriedHint")} />
          <StatTile label={t("carriedOver")} value={report.carriedOver} hint={t("carriedOverHint")} />
        </div>
        <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">{t("burndown")}</h2>
          <BurndownChart data={burndown} />
        </section>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">{t("completedHeading")}</h2>
            <TicketList tickets={completed} ws={ws} empty={t("noCompleted")} />
          </section>
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">{t("notCompletedHeading")}</h2>
            <TicketList tickets={remaining} ws={ws} empty={t("allCompleted")} />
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
