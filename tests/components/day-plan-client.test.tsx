// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DayPlanClient } from "@/components/day-plan/day-plan-client";
import type { DailyReport, RangeReport } from "@/lib/day-plan/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ report: vi.fn(), team: vi.fn(), push: vi.fn(), refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
vi.mock("@/app/actions/day-plan", () => ({
  dayPlanReportAction: (input: unknown) => mocks.report(input),
  teamDayAction: (input: unknown) => mocks.team(input),
  addDayPlanItemAction: vi.fn(),
  carryOverDayPlanAction: vi.fn(),
  deleteDayPlanSessionAction: vi.fn(),
  editDayPlanSessionAction: vi.fn(),
  endDayPlanSessionAction: vi.fn(),
  hideDayPlanItemAction: vi.fn(),
  hideDayPlanMeetingAction: vi.fn(),
  moveDayPlanItemAction: vi.fn(),
  removeDayPlanItemAction: vi.fn(),
  startDayPlanSessionAction: vi.fn(),
  updateDayPlanItemAction: vi.fn(),
}));
vi.mock("@/components/day-plan/day-plan-range", () => ({ DayPlanRange: () => <div>Range tab</div> }));
vi.mock("@/components/day-plan/day-plan-report", () => ({ DayPlanReport: () => <div>Day report</div> }));
vi.mock("@/components/day-plan/day-plan-add", () => ({ DayPlanAdd: () => <div>Add box</div> }));
vi.mock("@/components/day-plan/day-plan-item-row", () => ({ DayPlanItemRow: () => <li>Plan item</li> }));
vi.mock("@/components/day-plan/day-plan-running", () => ({ DayPlanRunning: () => <div>Running timer</div> }));
vi.mock("@/components/day-plan/day-plan-notice-dialog", () => ({
  DayPlanNoticeDialog: ({ open }: { open: boolean }) => (open ? <div data-testid="notice" /> : null),
}));

const initial: DailyReport = {
  day: "2026-01-05",
  userId: "u1",
  timeZone: "UTC",
  items: [],
  meetings: [],
  carryover: [],
  carryoverFrom: null,
};
const range: RangeReport = {} as RangeReport;

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/w/demo/day-plan");
  mocks.team.mockImplementation(async (input: { day: string }) => ({ ok: true, data: { day: input.day, timeZone: "UTC", rows: [] } }));
  mocks.report.mockImplementation(async (input: { day?: string }) => ({ ok: true, data: { ...initial, day: input.day ?? initial.day } }));
});
afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof DayPlanClient>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ dayPlan: en.dayPlan, common: en.common }}>
      <DayPlanClient
        workspaceId="w1"
        workspaceSlug="demo"
        initial={initial}
        today="2026-01-05"
        noticeSeen
        initialRange={range}
        currentUserId="u1"
        {...props}
      />
    </NextIntlClientProvider>,
  );

describe("DayPlanClient", () => {
  it("shows the first-use notice when unseen", () => {
    ui({ noticeSeen: false });
    expect(screen.getByTestId("notice")).toBeTruthy();
  });

  it("renders the three tabs and the visibility popover", () => {
    ui();
    expect(screen.getByRole("tab", { name: en.dayPlan.tabs.day })).toBeTruthy();
    expect(screen.getByRole("tab", { name: en.dayPlan.tabs.reports })).toBeTruthy();
    expect(screen.getByRole("tab", { name: en.dayPlan.tabs.team })).toBeTruthy();
    expect(mocks.team).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(en.dayPlan.visibility.short));
    expect(screen.getByText(en.dayPlan.visibility.title)).toBeTruthy();
  });

  it("switches to the reports tab", () => {
    ui();
    fireEvent.mouseDown(screen.getByRole("tab", { name: en.dayPlan.tabs.reports }));
    expect(screen.getByText("Range tab")).toBeTruthy();
  });

  const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }));

  it("writes the view to the URL and loads the team on first open", async () => {
    ui();
    openTab(en.dayPlan.tabs.team);
    expect(window.location.search).toContain("view=team");
    await waitFor(() => expect(mocks.team).toHaveBeenCalledWith({ workspaceId: "w1", day: "2026-01-05" }));
  });

  it("does not show the first-use notice on the Team tab", () => {
    ui({ noticeSeen: false, initialView: "team" });
    expect(screen.queryByTestId("notice")).toBeNull();
    openTab(en.dayPlan.tabs.day);
    expect(screen.getByTestId("notice")).toBeTruthy();
  });

  it("shares the day picked on the Team tab with My day", async () => {
    ui({ initialView: "team" });
    fireEvent.click(await screen.findByRole("button", { name: en.dayPlan.previousDay }));
    expect(mocks.report).not.toHaveBeenCalled();
    openTab(en.dayPlan.tabs.day);
    await waitFor(() => expect(mocks.report).toHaveBeenCalledWith({ workspaceId: "w1", day: "2026-01-04" }));
  });

  it("steps to the previous/next day and keeps the URL shareable", async () => {
    ui();
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.previousDay }));
    await waitFor(() => expect(mocks.report).toHaveBeenCalledWith({ workspaceId: "w1", day: "2026-01-04" }));
    expect(window.location.search).toContain("day=2026-01-04");
    await waitFor(() => expect((screen.getByLabelText(en.dayPlan.pickDay) as HTMLInputElement).value).toBe("2026-01-04"));
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.nextDay }));
    await waitFor(() => expect(mocks.report).toHaveBeenCalledWith({ workspaceId: "w1", day: "2026-01-05" }));
  });

  it("returns to today from the Today button when viewing another day", async () => {
    ui({ initial: { ...initial, day: "2026-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.today }));
    await waitFor(() => expect(mocks.report).toHaveBeenCalledWith({ workspaceId: "w1", day: "2026-01-05" }));
  });
});
