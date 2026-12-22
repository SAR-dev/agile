"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { BacklogDemo, BoardDragDemo, EpicsDemo, SprintsDemo } from "@/app/showcase/demos/board-demos";
import { GanttShowcase } from "@/app/showcase/gantt-demos";
import { MeetingsShowcase } from "@/app/showcase/meetings-demos";
import { BurndownChart } from "@/components/board/burndown-chart";
import { CumulativeFlowChart } from "@/components/board/cumulative-flow-chart";
import { ScopeChangeList } from "@/components/board/scope-change-list";
import { VelocityChart } from "@/components/board/velocity-chart";
import { ActiveSprintMiniCard } from "@/components/home/active-sprint-mini-card";
import { IssueChip } from "@/components/issues/issue-chip";
import { IssueTimeline } from "@/components/projects/timeline/issue-timeline";
import { buildIssueTimeline, type TimelineIssueInput } from "@/components/projects/timeline/timeline-model";
import { AgingList } from "@/components/reports/aging-list";
import { CycleTimeScatter } from "@/components/reports/cycle-time-scatter";
import { ThroughputChart } from "@/components/reports/throughput-chart";
import { WorkloadTable } from "@/components/reports/workload-table";
import { IssueKey } from "@/components/ui/issue-meta";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { todayISO } from "@/lib/format/date";
import { type FeatureTab, FeatureTabs } from "./feature-tabs";
import { RICH } from "./highlight";
import { TriageGraphic } from "./lazy-graphics";
import { Container, SectionHeading } from "./sections";

const DEMO_WS = "demo";
const DEMO_WS_ID = "00000000-0000-4000-8000-000000000010";

/** Dashboard: the active sprint card followed by recent work, as Home shows them. */
function DashboardDemo() {
  const t = useTranslations("landing");
  return (
    <div className="flex max-w-xl flex-col gap-3">
      <ActiveSprintMiniCard name="Sprint 15" daysLeft={4} completed={8} total={13} />
      <div className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
        <IssueChip projectKey="DEMO" number={2} title={t("demoIssues.boardOverflow")} category="doing" statusName="In progress" />
        <IssueChip projectKey="DEMO" number={1} title={t("demoIssues.login500")} category="todo" statusName="To do" />
        <IssueChip projectKey="DEMO" number={3} title={t("demoIssues.sprintCsv")} category="done" statusName="Done" />
      </div>
    </div>
  );
}

/** Calendar: the real read-only issue timeline with sample dates around today. */
function CalendarDemo() {
  // Dates come from the browser's today, so they are built after mount (never during SSR).
  const [today, setToday] = React.useState<string | null>(null);
  React.useEffect(() => setToday(todayISO()), []);
  const timeline = React.useMemo(() => {
    if (!today) return null;
    const day = 24 * 60 * 60 * 1000;
    const at = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * day).toISOString().slice(0, 10);
    const issues: TimelineIssueInput[] = [
      {
        id: "i1",
        key: "DEMO-1",
        title: "Login page returns 500",
        category: "todo",
        statusName: "To do",
        startDate: at(-6),
        dueDate: at(2),
      },
      {
        id: "i2",
        key: "DEMO-2",
        title: "Board columns overflow on mobile",
        category: "doing",
        statusName: "In progress",
        startDate: at(-3),
        dueDate: at(5),
      },
      {
        id: "i3",
        key: "DEMO-3",
        title: "Export sprint report as CSV",
        category: "done",
        statusName: "Done",
        startDate: at(-10),
        dueDate: at(-1),
      },
      { id: "i4", key: "DEMO-4", title: "Invite email template", category: "todo", statusName: "To do", startDate: at(1), dueDate: at(9) },
    ];
    return buildIssueTimeline(issues, today);
  }, [today]);
  if (!timeline) return <div aria-hidden="true" className="h-72" />;
  return (
    <div className="flex h-80 flex-col">
      <IssueTimeline ws={DEMO_WS} workspaceId={DEMO_WS_ID} timeline={timeline} initialZoom="month" />
    </div>
  );
}

const REPORT_CHARTS = ["cycleTime", "throughput", "workload", "aging", "velocity", "cumulativeFlow"] as const;
type ReportChart = (typeof REPORT_CHARTS)[number];

/** Reports: the same charts the project reports page shows, with a small picker. */
function ReportsDemo() {
  const t = useTranslations("landing");
  const [chart, setChart] = React.useState<ReportChart>("cycleTime");
  return (
    <div className="flex flex-col gap-3">
      <Select value={chart} onValueChange={(value) => setChart(value as ReportChart)}>
        <SelectTrigger aria-label={t("planToReport.chartLabel")} className="h-8 w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {REPORT_CHARTS.map((value) => (
            <SelectItem key={value} value={value}>
              {t(`planToReport.charts.${value}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {chart === "cycleTime" ? <CycleTimeScatter /> : null}
      {chart === "throughput" ? <ThroughputChart /> : null}
      {chart === "workload" ? <WorkloadTable /> : null}
      {chart === "aging" ? <AgingList /> : null}
      {chart === "velocity" ? <VelocityChart /> : null}
      {chart === "cumulativeFlow" ? <CumulativeFlowChart /> : null}
    </div>
  );
}

/** Baselines: two snapshots compared, added / removed / changed. */
function BaselinesDemo() {
  const t = useTranslations("landing");
  const rows = [
    { kind: "added" as const, key: "DEMO-4", text: t("planToReport.baselineAdded") },
    { kind: "removed" as const, key: "DEMO-9", text: t("planToReport.baselineRemoved") },
    { kind: "changed" as const, key: "DEMO-2", text: t("planToReport.baselineChanged") },
    { kind: "added" as const, key: "DEMO-6", text: t("planToReport.baselineAdded2") },
    { kind: "removed" as const, key: "DEMO-7", text: t("planToReport.baselineRemoved2") },
    { kind: "changed" as const, key: "DEMO-5", text: t("planToReport.baselineChanged2") },
  ];
  const tone = { added: "text-status-done-fg", removed: "text-destructive", changed: "text-status-progress-fg" } as const;
  const sign = { added: "+", removed: "−", changed: "~" } as const;
  return (
    <div className="flex max-w-xl flex-col gap-1 rounded-lg border border-border bg-card p-2 text-sm">
      <p className="px-1 text-xs text-muted-foreground">{t("planToReport.baselineCaption")}</p>
      {rows.map((row) => (
        <div key={row.key} className="flex items-center gap-2 rounded-md px-1 py-1 hover:bg-accent">
          <span aria-hidden="true" className={`w-3 text-center font-mono ${tone[row.kind]}`}>
            {sign[row.kind]}
          </span>
          <span className="w-16 shrink-0">
            <IssueKey projectKey="DEMO" number={Number(row.key.split("-")[1])} />
          </span>
          <span className="min-w-0 truncate">{row.text}</span>
        </div>
      ))}
    </div>
  );
}

/** Sprint report: the burndown beside the scope changes it explains. */
function SprintReportDemo() {
  return (
    <div className="flex flex-col gap-3 xl:flex-row">
      <div className="min-w-0 flex-1">
        <BurndownChart />
      </div>
      <div className="min-w-0 flex-1">
        <ScopeChangeList />
      </div>
    </div>
  );
}

/**
 * Plan to report: four stages, three real demos each. The outer level is
 * underline tabs, the inner one a pill switcher, and the demos mount lazily.
 */
export function PlanToReport() {
  const t = useTranslations("landing");

  const inner = (group: string, items: FeatureTab[]) => <FeatureTabs layoutId={`plan-to-report-${group}`} variant="pill" tabs={items} />;

  const groups: FeatureTab[] = [
    {
      id: "plan",
      label: t("planToReport.groups.plan"),
      demo: inner("plan", [
        {
          id: "triage",
          label: t("planToReport.items.triage.label"),
          benefit: t.rich("planToReport.items.triage.benefit", RICH),
          demo: <TriageGraphic />,
        },
        {
          id: "backlog",
          label: t("planToReport.items.backlog.label"),
          benefit: t.rich("planToReport.items.backlog.benefit", RICH),
          demo: <BacklogDemo />,
        },
        {
          id: "sprints",
          label: t("planToReport.items.sprints.label"),
          benefit: t.rich("planToReport.items.sprints.benefit", RICH),
          demo: <SprintsDemo />,
        },
      ]),
    },
    {
      id: "deliver",
      label: t("planToReport.groups.deliver"),
      demo: inner("deliver", [
        {
          id: "board",
          label: t("planToReport.items.board.label"),
          benefit: t.rich("planToReport.items.board.benefit", RICH),
          demo: <BoardDragDemo showDone showCreate={false} />,
        },
        {
          id: "dashboard",
          label: t("planToReport.items.dashboard.label"),
          benefit: t.rich("planToReport.items.dashboard.benefit", RICH),
          demo: <DashboardDemo />,
        },
        {
          id: "meetings",
          label: t("planToReport.items.meetings.label"),
          benefit: t.rich("planToReport.items.meetings.benefit", RICH),
          detail: t("planToReport.items.meetings.detail"),
          demo: <MeetingsShowcase bare compact />,
        },
      ]),
    },
    {
      id: "schedule",
      label: t("planToReport.groups.schedule"),
      demo: inner("schedule", [
        {
          id: "roadmap",
          label: t("planToReport.items.roadmap.label"),
          benefit: t.rich("planToReport.items.roadmap.benefit", RICH),
          demo: <GanttShowcase bare compact />,
        },
        {
          id: "epics",
          label: t("planToReport.items.epics.label"),
          benefit: t.rich("planToReport.items.epics.benefit", RICH),
          demo: <EpicsDemo />,
        },
        {
          id: "calendar",
          label: t("planToReport.items.calendar.label"),
          benefit: t.rich("planToReport.items.calendar.benefit", RICH),
          demo: <CalendarDemo />,
        },
      ]),
    },
    {
      id: "report",
      label: t("planToReport.groups.report"),
      demo: inner("report", [
        {
          id: "sprintReport",
          label: t("planToReport.items.sprintReport.label"),
          benefit: t.rich("planToReport.items.sprintReport.benefit", RICH),
          demo: <SprintReportDemo />,
        },
        {
          id: "reports",
          label: t("planToReport.items.reports.label"),
          benefit: t.rich("planToReport.items.reports.benefit", RICH),
          demo: <ReportsDemo />,
        },
        {
          id: "baselines",
          label: t("planToReport.items.baselines.label"),
          benefit: t.rich("planToReport.items.baselines.benefit", RICH),
          demo: <BaselinesDemo />,
        },
      ]),
    },
  ];

  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-4 border-b border-border bg-muted">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <SectionHeading id="features-title" eyebrow={t("nav.features")} title={t("planToReport.heading")}>
          {t.rich("planToReport.intro", RICH)}
        </SectionHeading>
        <FeatureTabs layoutId="plan-to-report" tabs={groups} frameInert={false} />
      </Container>
    </section>
  );
}
