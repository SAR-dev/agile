import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AgingList } from "@/components/reports/aging-list";
import { CsvButton } from "@/components/reports/csv-button";
import { EstimateVarianceTable } from "@/components/reports/estimate-variance-table";
import { CreatedResolvedChart, CycleTimeScatter, ThroughputChart, TimeInStatusChart } from "@/components/reports/lazy-reports";
import { ReportFilterBar } from "@/components/reports/report-filter-bar";
import { SprintCommitmentTable } from "@/components/reports/sprint-commitment-table";
import { LongestWaitsList } from "@/components/reports/time-in-status-chart";
import { WorkloadTable } from "@/components/reports/workload-table";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { StatTile } from "@/components/ui/stat-tile";
import { csvFilename } from "@/lib/export/csv";
import { getCtx } from "@/lib/permissions/ctx";
import { getAnalytics } from "@/lib/reports/analytics";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

const DAY_MS = 86_400_000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function dayStart(value: string | undefined, fallback: Date): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function Section({
  title,
  description,
  csv,
  children,
}: {
  title: string;
  description: string;
  csv?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {csv}
      </div>
      {children}
    </section>
  );
}

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const query = await searchParams;
  const param = (key: string) => (typeof query[key] === "string" ? (query[key] as string) : undefined);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const to = dayStart(param("to"), today);
  let from = dayStart(param("from"), new Date(to.getTime() - 89 * DAY_MS));
  if (from > to) from = to;
  if (to.getTime() - from.getTime() > 366 * DAY_MS) from = new Date(to.getTime() - 366 * DAY_MS);
  const toExclusive = new Date(to.getTime() + DAY_MS);
  const assigneeParam = param("assignee");

  const [t, nav] = await Promise.all([getTranslations("reports"), getTranslations("nav")]);
  const data = await getAnalytics(ctx, workspace.id, {
    workspaceSlug: ws,
    projectKey: param("project") ?? null,
    typeKey: param("type") ?? null,
    assigneeId: assigneeParam && UUID_RE.test(assigneeParam) ? assigneeParam : null,
    from,
    to: toExclusive,
  });

  const fmtDays = (value: number | null) => (value === null ? "—" : String(value));
  const agingRows = data.aging.flatMap((group) =>
    group.items.map((item) => [item.key, item.title, group.statusName, item.assignee?.name ?? "", item.ageDays]),
  );
  const throughputRows = data.throughput.points.map((point) => [
    point.week,
    point.total,
    ...data.throughput.types.map((type) => point.byType[type.key] ?? 0),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("reports")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("title")} meta={t("meta")} />
        <ReportFilterBar
          workspaceSlug={ws}
          projects={data.options.projects.map((p) => ({ value: p.key, label: `${p.key} · ${p.name}` }))}
          types={data.options.types.map((type) => ({ value: type.key, label: type.name }))}
          people={data.options.people.map((person) => ({ value: person.id, label: person.name }))}
          initial={{
            project: param("project") ?? "",
            type: param("type") ?? "",
            assignee: assigneeParam ?? "",
            from: from.toISOString().slice(0, 10),
            to: to.toISOString().slice(0, 10),
          }}
        />
        {data.filters.truncated ? (
          <p className="text-xs text-muted-foreground">{t("truncatedNote", { count: data.filters.totalIssues })}</p>
        ) : null}

        <Section
          title={t("agingTitle")}
          description={t("agingDesc")}
          csv={
            <CsvButton filename={csvFilename(["aging-wip"])} headers={["key", "title", "status", "assignee", "ageDays"]} rows={agingRows} />
          }
        >
          <AgingList groups={data.aging} agingDays={data.filters.agingDays} />
        </Section>

        <Section
          title={t("cycleTitle")}
          description={t("cycleDesc")}
          csv={
            <CsvButton
              filename={csvFilename(["cycle-lead"])}
              headers={["key", "leadDays", "cycleDays"]}
              rows={data.cycleLead.points.map((point) => [point.key, point.leadDays, point.cycleDays])}
            />
          }
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatTile label={t("cycleMedianLabel")} value={`${fmtDays(data.cycleLead.cycleMedian)} ${t("daysUnit")}`} />
            <StatTile label={t("cycleP85Label")} value={`${fmtDays(data.cycleLead.cycleP85)} ${t("daysUnit")}`} />
            <StatTile label={t("leadMedianLabel")} value={`${fmtDays(data.cycleLead.leadMedian)} ${t("daysUnit")}`} />
            <StatTile label={t("leadP85Label")} value={`${fmtDays(data.cycleLead.leadP85)} ${t("daysUnit")}`} />
            <StatTile label={t("doneCountLabel")} value={data.cycleLead.count} />
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <CycleTimeScatter stats={data.cycleLead} />
          </div>
          {data.cycleLead.doneWithoutDoing > 0 ? (
            <p className="text-xs text-muted-foreground">{t("doneWithoutDoingNote", { count: data.cycleLead.doneWithoutDoing })}</p>
          ) : null}
          {data.cycleLead.partialHistory > 0 ? (
            <p className="text-xs text-muted-foreground">{t("partialHistoryNote", { count: data.cycleLead.partialHistory })}</p>
          ) : null}
        </Section>

        <Section
          title={t("throughputTitle")}
          description={t("throughputDesc")}
          csv={
            <CsvButton
              filename={csvFilename(["throughput"])}
              headers={["week", "total", ...data.throughput.types.map((type) => type.name)]}
              rows={throughputRows}
            />
          }
        >
          <div className="rounded-lg border border-border bg-card p-4">
            <ThroughputChart types={data.throughput.types} points={data.throughput.points} />
          </div>
        </Section>

        <Section
          title={t("createdResolvedTitle")}
          description={t("createdResolvedDesc")}
          csv={
            <CsvButton
              filename={csvFilename(["created-vs-resolved"])}
              headers={["week", "created", "resolved", "open"]}
              rows={data.createdResolved.map((point) => [point.week, point.created, point.resolved, point.open])}
            />
          }
        >
          <div className="rounded-lg border border-border bg-card p-4">
            <CreatedResolvedChart points={data.createdResolved} />
          </div>
        </Section>

        <Section
          title={t("timeInStatusTitle")}
          description={t("timeInStatusDesc")}
          csv={
            <CsvButton
              filename={csvFilename(["time-in-status"])}
              headers={["status", "issues", "totalDays", "medianDays"]}
              rows={data.timeInStatus.map((row) => [row.statusName, row.issues, row.totalDays, row.medianDays ?? ""])}
            />
          }
        >
          <div className="rounded-lg border border-border bg-card p-4">
            <TimeInStatusChart rows={data.timeInStatus} />
          </div>
          <h3 className="text-base font-semibold">{t("longestWaitsTitle")}</h3>
          <LongestWaitsList waits={data.longestWaits} />
        </Section>

        <Section
          title={t("workloadTitle")}
          description={t("workloadDesc")}
          csv={
            <CsvButton
              filename={csvFilename(["workload"])}
              headers={["person", "open", "points", "overdue", "dueSoon"]}
              rows={data.workload.map((row) => [
                row.userId ? row.name : t("unassignedLabel"),
                row.open,
                row.points,
                row.overdue,
                row.dueSoon,
              ])}
            />
          }
        >
          <p className="text-xs text-muted-foreground">{t("workloadAsOf")}</p>
          <div className="rounded-lg border border-border bg-card p-2">
            <WorkloadTable rows={data.workload} />
          </div>
        </Section>

        <Section
          title={t("sprintCommitmentTitle")}
          description={t("sprintCommitmentDesc")}
          csv={
            <CsvButton
              filename={csvFilename(["sprint-commitment"])}
              headers={[
                "project",
                "sprint",
                "state",
                "planned",
                "added",
                "removed",
                "completed",
                "carriedOver",
                "plannedPoints",
                "completedPoints",
              ]}
              rows={data.sprintCommitment.map((row) => [
                row.projectKey,
                row.sprintName,
                row.state,
                row.planned,
                row.added,
                row.removed,
                row.completed,
                row.carriedOver,
                row.plannedPoints,
                row.completedPoints,
              ])}
            />
          }
        >
          <div className="rounded-lg border border-border bg-card p-2">
            <SprintCommitmentTable rows={data.sprintCommitment} />
          </div>
        </Section>

        <Section
          title={t("estimateTitle")}
          description={t("estimateDesc")}
          csv={
            <CsvButton
              filename={csvFilename(["estimate-vs-logged"])}
              headers={["key", "title", "type", "estimatePoints", "loggedHours"]}
              rows={data.estimateVariance.rows.map((row) => [row.key, row.title, row.typeName, row.estimate ?? "", row.loggedHours])}
            />
          }
        >
          <EstimateVarianceTable data={data.estimateVariance} />
        </Section>

        <p className="text-xs text-muted-foreground">{t("methodologyNote")}</p>
      </div>
    </>
  );
}
