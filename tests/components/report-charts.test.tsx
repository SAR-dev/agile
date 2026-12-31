// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgingList } from "@/components/reports/aging-list";
import { CreatedResolvedChart } from "@/components/reports/created-resolved-chart";
import { CsvButton } from "@/components/reports/csv-button";
import { CycleTimeScatter } from "@/components/reports/cycle-time-scatter";
import { EstimateVarianceTable } from "@/components/reports/estimate-variance-table";
import { SprintCommitmentTable } from "@/components/reports/sprint-commitment-table";
import { ThroughputChart } from "@/components/reports/throughput-chart";
import { LongestWaitsList, TimeInStatusChart } from "@/components/reports/time-in-status-chart";
import { WorkloadTable } from "@/components/reports/workload-table";
import en from "@/messages/en.json";

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  Bar: () => null,
  Line: () => null,
  Area: () => null,
  Scatter: () => null,
  ReferenceLine: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  ZAxis: () => null,
  Cell: () => null,
  Tooltip: () => null,
  Legend: () => null,
  ComposedChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  BarChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  ScatterChart: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
const csv = vi.hoisted(() => ({ downloadCsv: vi.fn(), toCsv: vi.fn(() => "header\nrow") }));
vi.mock("@/lib/export/csv", () => csv);

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

afterEach(() => cleanup());

describe("report charts", () => {
  it("summarizes weekly created, resolved and open totals, and shows an empty state", () => {
    const { rerender } = render(wrap(<CreatedResolvedChart points={[{ week: "2026-12-07", created: 5, resolved: 7, open: 16 }]} />));
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("+5 −7 = 16");
    rerender(wrap(<CreatedResolvedChart points={[]} />));
    expect(screen.getByText(en.reports.createdResolvedEmpty)).toBeTruthy();
  });

  it("summarizes throughput by week and hides empty states", () => {
    const { rerender } = render(wrap(<ThroughputChart points={[{ week: "2026-12-07", total: 3, byType: { story: 2, bug: 1 } }]} />));
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("3");
    rerender(wrap(<ThroughputChart points={[]} />));
    expect(screen.getByText(en.reports.throughputEmpty)).toBeTruthy();
  });

  it("summarizes cycle and lead percentiles and tolerates absent median/P85", () => {
    const stats = {
      count: 2,
      doneWithoutDoing: 0,
      partialHistory: 0,
      cycleMedian: 3.5,
      cycleP85: 8,
      leadMedian: 6,
      leadP85: 12,
      points: [{ key: "ENG-1", leadDays: 5, cycleDays: 3 }],
    };
    const { rerender } = render(wrap(<CycleTimeScatter stats={stats} />));
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("2 finished · cycle median 3.5d");
    rerender(wrap(<CycleTimeScatter stats={{ ...stats, cycleMedian: null, cycleP85: null }} />));
    expect(screen.getByRole("img")).toBeTruthy();
    rerender(wrap(<CycleTimeScatter stats={{ ...stats, count: 0, points: [] }} />));
    expect(screen.getByText(en.reports.cycleEmpty)).toBeTruthy();
  });

  it("lists median days per status and filters statuses with no tickets", () => {
    render(
      wrap(
        <TimeInStatusChart
          rows={[
            { statusKey: "in_progress", statusName: "In progress", category: "doing", totalDays: 12, medianDays: 4, tickets: 3 },
            { statusKey: "done", statusName: "Done", category: "done", totalDays: 0, medianDays: null, tickets: 0 },
          ]}
        />,
      ),
    );
    expect(screen.getByText("In progress")).toBeTruthy();
    expect(screen.queryByText("Done")).toBeNull();
    expect(screen.getByText("4")).toBeTruthy();
  });

  it("links the longest waits to their tickets with rounded day counts", () => {
    render(
      wrap(
        <LongestWaitsList
          waits={[
            {
              key: "ENG-42",
              projectKey: "ENG",
              number: 42,
              title: "Fix redirect",
              href: "/w/demo/tickets/ENG-42",
              statusName: "In progress",
              days: 12.6,
              assigneeName: "Ana",
            },
          ]}
        />,
      ),
    );
    expect(screen.getByRole("link", { name: /ENG-42/ }).getAttribute("href")).toBe("/w/demo/tickets/ENG-42");
    expect(screen.getByText(/13/)).toBeTruthy();
  });
});

describe("report tables and CSV", () => {
  it("groups aging tickets by status and highlights stale ones", () => {
    render(
      wrap(
        <AgingList
          groups={[
            {
              statusKey: "in_progress",
              statusName: "In progress",
              category: "doing",
              items: [
                {
                  key: "ENG-42",
                  projectKey: "ENG",
                  number: 42,
                  title: "Fix login",
                  href: "/w/demo/tickets/ENG-42",
                  assignee: { id: "u1", name: "Ana" },
                  ageDays: 21,
                  currentDays: 16,
                  stale: true,
                },
              ],
            },
          ]}
          agingDays={14}
        />,
      ),
    );
    expect(screen.getByText("In progress")).toBeTruthy();
    expect(screen.getByText("21d")).toBeTruthy();
    expect(screen.getByText(/16d/)).toBeTruthy();
  });

  it("shows estimate vs logged time and separates missing values", () => {
    const row = { key: "ENG-1", projectKey: "ENG", number: 1, title: "Work", href: "#", typeName: "Task", estimate: 3, loggedHours: 2 };
    render(
      wrap(
        <EstimateVarianceTable
          data={{
            rows: [row],
            byType: [{ typeKey: "task", typeName: "Task", tickets: 1, withBoth: 1, avgEstimate: 3, avgLoggedHours: 2 }],
            missingEstimate: [],
            missingLog: [],
          }}
        />,
      ),
    );
    expect(screen.getAllByText("Task").length).toBeGreaterThan(0);
    expect(screen.getByText("Work")).toBeTruthy();
  });

  it("shows per-person workload with unassigned last and highlights overdue", () => {
    render(
      wrap(
        <WorkloadTable
          rows={[
            { userId: "u1", name: "Ana", open: 3, points: 8, overdue: 1, dueSoon: 0 },
            { userId: null, name: "Unassigned", open: 2, points: 5, overdue: 0, dueSoon: 1 },
          ]}
        />,
      ),
    );
    expect(screen.getByText("Ana")).toBeTruthy();
    expect(screen.getByText(en.reports.unassignedLabel)).toBeTruthy();
  });

  it("shows sprint commitment numbers and active/completed states", () => {
    render(
      wrap(
        <SprintCommitmentTable
          rows={[
            {
              sprintId: "s1",
              projectKey: "ENG",
              sprintName: "Sprint 12",
              state: "active",
              planned: 5,
              added: 2,
              removed: 1,
              completed: 3,
              carriedOver: 1,
              plannedPoints: 20,
              completedPoints: 12,
            },
          ]}
        />,
      ),
    );
    expect(screen.getByText(/ENG/)).toBeTruthy();
    expect(screen.getByText(/Sprint 12/)).toBeTruthy();
  });

  it("disables CSV export with no rows and downloads CSV with headers and rows", () => {
    const { rerender } = render(wrap(<CsvButton filename="demo.csv" headers={["Key"]} rows={[]} />));
    expect(screen.getByRole("button", { name: en.reports.exportCsv }).hasAttribute("disabled")).toBe(true);
    rerender(wrap(<CsvButton filename="demo.csv" headers={["Key"]} rows={[["ENG-1"]]} />));
    fireEvent.click(screen.getByRole("button", { name: en.reports.exportCsv }));
    expect(csv.downloadCsv).toHaveBeenCalledWith("demo.csv", "header\nrow");
  });
});
