import { getTranslations } from "next-intl/server";
import { AgingList } from "@/components/reports/aging-list";
import { CsvButton } from "@/components/reports/csv-button";
import { EstimateVarianceTable } from "@/components/reports/estimate-variance-table";
import { CreatedResolvedChart, CycleTimeScatter, ThroughputChart, TimeInStatusChart } from "@/components/reports/lazy-reports";
import { SprintCommitmentTable } from "@/components/reports/sprint-commitment-table";
import { LongestWaitsList } from "@/components/reports/time-in-status-chart";
import { WorkloadTable } from "@/components/reports/workload-table";
import { StatTile } from "@/components/ui/stat-tile";
import { csvFilename } from "@/lib/export/csv";
import type { ReportView } from "@/lib/nav/views";
import type { AnalyticsData } from "@/lib/reports/analytics";

type CsvRow = (string | number)[];

const fmtDays = (value: number | null) => (value === null ? "—" : String(value));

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

/**
 * One report section per view (section 7): the page keeps the header, filter bar and data
 * load, this file owns the rendering. Split out to keep the page under the size ratchet.
 */
export async function ReportSection({
  view,
  data,
  agingRows,
  throughputRows,
}: {
  view: ReportView;
  data: AnalyticsData;
  agingRows: CsvRow[];
  throughputRows: CsvRow[];
}) {
  const t = await getTranslations("reports");
  const sections: Record<ReportView, React.ReactNode> = {
    aging: (
      <Section
        title={t("agingTitle")}
        description={t("agingDesc")}
        csv={
          <CsvButton filename={csvFilename(["aging-wip"])} headers={["key", "title", "status", "assignee", "ageDays"]} rows={agingRows} />
        }
      >
        <AgingList groups={data.aging} agingDays={data.filters.agingDays} />
      </Section>
    ),
    cycle: (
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
    ),
    throughput: (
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
    ),
    "created-resolved": (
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
    ),
    "time-in-status": (
      <Section
        title={t("timeInStatusTitle")}
        description={t("timeInStatusDesc")}
        csv={
          <CsvButton
            filename={csvFilename(["time-in-status"])}
            headers={["status", "tickets", "totalDays", "medianDays"]}
            rows={data.timeInStatus.map((row) => [row.statusName, row.tickets, row.totalDays, row.medianDays ?? ""])}
          />
        }
      >
        <div className="rounded-lg border border-border bg-card p-4">
          <TimeInStatusChart rows={data.timeInStatus} />
        </div>
        <h3 className="text-base font-semibold">{t("longestWaitsTitle")}</h3>
        <LongestWaitsList waits={data.longestWaits} />
      </Section>
    ),
    workload: (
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
    ),
    "sprint-commitment": (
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
    ),
    "estimate-accuracy": (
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
    ),
  };
  return sections[view] ?? null;
}
