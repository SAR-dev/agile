// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const { teamDayAction } = vi.hoisted(() => ({ teamDayAction: vi.fn() }));
vi.mock("@/app/actions/day-plan", () => ({ teamDayAction }));

import { TeamView } from "@/components/day-plan/team-view";
import type { TeamBlock, TeamDay, TeamPlanItem, TeamRow } from "@/lib/day-plan/team";

const DAY = "2026-12-24";
const NEXT = "2026-12-25";
const PREV = "2026-12-23";

function planItem(overrides: Partial<TeamPlanItem> = {}): TeamPlanItem {
  return {
    id: "i-1",
    label: "ENG-42 · Fix login redirect",
    href: "/w/acme/tickets/ENG-42",
    running: false,
    plannedStartsAt: null,
    plannedEndedAt: null,
    phase: "next",
    blocked: false,
    blockerReason: null,
    meeting: false,
    allDay: false,
    ...overrides,
  };
}

function block(overrides: Partial<TeamBlock> = {}): TeamBlock {
  return {
    id: "b-1",
    kind: "ticket",
    label: "ENG-42 · Fix login redirect",
    href: "/w/acme/tickets/ENG-42",
    startMinute: 540,
    endMinute: 600,
    running: false,
    upcoming: false,
    planned: false,
    blocked: false,
    ...overrides,
  };
}

function row(overrides: Partial<TeamRow> = {}): TeamRow {
  return {
    userId: "u-ada",
    name: "Ada Lovelace",
    title: "Engineer",
    running: 0,
    blocks: [block()],
    plan: [planItem()],
    ...overrides,
  };
}

function teamDay(overrides: Partial<TeamDay> = {}): TeamDay {
  return { day: DAY, timeZone: "UTC", rows: [row()], ...overrides };
}

/** Stands in for the page: it owns the day and writes it to the URL. */
function Harness({ initial, today, active = true }: { initial?: TeamDay; today: string; active?: boolean }) {
  const [day, setDay] = React.useState(initial?.day ?? DAY);
  return (
    <TeamView
      workspaceId="ws-1"
      initial={initial}
      day={day}
      today={today}
      currentUserId="u-ada"
      active={active}
      onDayChange={(next) => {
        window.history.replaceState(null, "", `?day=${next}`);
        setDay(next);
      }}
    />
  );
}

function renderTeam(initial = teamDay(), today = DAY, locale: "en" | "ja" = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "ja" ? ja : en}>
      <Harness initial={initial} today={today} />
    </NextIntlClientProvider>,
  );
}

const details = () => document.querySelector('[aria-live="polite"]') as HTMLElement;

/** The view opens on the list; the timeline is the other toggle. */
function openTimeline(locale: "en" | "ja" = "en") {
  fireEvent.click(screen.getByRole("radio", { name: locale === "ja" ? ja.dayPlan.teamTabs.timeline : en.dayPlan.teamTabs.timeline }));
}

beforeEach(() => {
  teamDayAction.mockReset();
  teamDayAction.mockImplementation(async ({ day }: { day: string }) => ({ ok: true, data: teamDay({ day }) }));
  window.history.replaceState(null, "", "/w/acme/team");
});

afterEach(() => cleanup());

describe("date navigation", () => {
  it("shows the current day, timezone and navigation controls without a Today button", () => {
    renderTeam();
    expect((screen.getByLabelText(en.dayPlan.pickDay) as HTMLInputElement).value).toBe(DAY);
    expect(screen.getByRole("button", { name: en.dayPlan.previousDay })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.dayPlan.nextDay })).toBeTruthy();
    expect(screen.getByRole("button", { name: en.dayPlan.teamRefresh })).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.dayPlan.today })).toBeNull();
    expect(screen.getByText(en.dayPlan.teamTimeZone.replace("{zone}", "UTC"))).toBeTruthy();
    expect(screen.getByText(/December 24, 2026/)).toBeTruthy();
  });

  it("steps forward and back with the arrow buttons, updates the URL and offers Today", async () => {
    renderTeam();
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.nextDay }));
    expect(teamDayAction).toHaveBeenCalledWith({ workspaceId: "ws-1", day: NEXT });
    expect(window.location.search).toContain(`day=${NEXT}`);
    await waitFor(() => expect((screen.getByLabelText(en.dayPlan.pickDay) as HTMLInputElement).value).toBe(NEXT));
    expect(await screen.findByText(/December 25, 2026/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.today }));
    expect(teamDayAction).toHaveBeenCalledWith({ workspaceId: "ws-1", day: DAY });
    await waitFor(() => expect(screen.queryByRole("button", { name: en.dayPlan.today })).toBeNull());
    expect((screen.getByLabelText(en.dayPlan.pickDay) as HTMLInputElement).value).toBe(DAY);

    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.previousDay }));
    expect(teamDayAction).toHaveBeenCalledWith({ workspaceId: "ws-1", day: PREV });
    expect(window.location.search).toContain(`day=${PREV}`);
    await waitFor(() => expect((screen.getByLabelText(en.dayPlan.pickDay) as HTMLInputElement).value).toBe(PREV));
    expect(await screen.findByText(/December 23, 2026/)).toBeTruthy();
  });

  it("loads the day chosen in the date picker", async () => {
    renderTeam();
    fireEvent.change(screen.getByLabelText(en.dayPlan.pickDay), { target: { value: "2026-12-20" } });
    expect(teamDayAction).toHaveBeenCalledWith({ workspaceId: "ws-1", day: "2026-12-20" });
    expect(window.location.search).toContain("day=2026-12-20");
    await screen.findByText(/December 20, 2026/);
    expect((screen.getByLabelText(en.dayPlan.pickDay) as HTMLInputElement).value).toBe("2026-12-20");
  });

  it("disables navigation while a refresh is in flight and re-enables it afterwards", async () => {
    let resolveDay!: (value: Awaited<ReturnType<typeof teamDayAction>>) => void;
    teamDayAction.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDay = resolve;
        }),
    );
    renderTeam();

    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.teamRefresh }));
    expect(teamDayAction).toHaveBeenCalledWith({ workspaceId: "ws-1", day: DAY });
    expect((screen.getByRole("button", { name: en.dayPlan.previousDay }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: en.dayPlan.nextDay }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: en.dayPlan.teamRefresh }) as HTMLButtonElement).disabled).toBe(true);

    await act(async () => resolveDay({ ok: true, data: teamDay() }));
    expect((screen.getByRole("button", { name: en.dayPlan.previousDay }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows an error with a Retry button when loading a day fails", async () => {
    teamDayAction.mockResolvedValueOnce({ ok: false, error: { code: "upstream", message: "Unavailable" } });
    renderTeam();
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.nextDay }));

    expect((await screen.findByRole("alert")).textContent).toContain(en.dayPlan.teamError);
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.teamRetry }));
    await waitFor(() => expect(teamDayAction).toHaveBeenCalledTimes(2));
    expect(teamDayAction).toHaveBeenLastCalledWith({ workspaceId: "ws-1", day: NEXT });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("member sections and task items", () => {
  it("renders the legend, person column, hour axis and a member's plan, with no durations anywhere", () => {
    renderTeam(
      teamDay({
        rows: [
          row(),
          row({
            userId: "u-mo",
            name: "Mo Tanaka",
            title: null,
            blocks: [],
            plan: [],
          }),
        ],
      }),
    );

    // The list tab is open first: the member's plan, with no durations anywhere.
    const list = screen.getByRole("list", { name: en.dayPlan.teamListAria });
    expect(within(list).getByText(/Ada Lovelace/)).toBeTruthy();
    expect(within(list).getByText(new RegExp(en.dayPlan.teamYou))).toBeTruthy();
    expect(within(list).getAllByText("Engineer")).toHaveLength(1);
    expect(within(list).getByRole("link", { name: "ENG-42 · Fix login redirect" }).getAttribute("href")).toBe("/w/acme/tickets/ENG-42");
    expect(screen.queryByText("1h 05m")).toBeNull();
    expect(screen.queryByText("1h 00m")).toBeNull();
    expect(within(list).getByText("Mo Tanaka")).toBeTruthy();
    expect(within(list).getByText(en.dayPlan.teamNoTitle)).toBeTruthy();
    expect(within(list).getByText(en.dayPlan.teamNoPlan)).toBeTruthy();

    // The timeline is the second tab.
    openTimeline();
    for (const key of ["ticket", "page", "meeting", "planned", "now"] as const) {
      expect(screen.getByText(en.dayPlan.teamLegend[key])).toBeTruthy();
    }
    expect(screen.getByText(en.dayPlan.teamPersonColumn)).toBeTruthy();
    for (const hour of ["00", "03", "06", "09", "12", "15", "18", "21", "24"]) {
      expect(screen.getByText(hour)).toBeTruthy();
    }
  });

  it("marks running plan items and replaces missing sources with Unavailable", () => {
    renderTeam(
      teamDay({
        rows: [
          row({
            blocks: [block({ label: "", href: null, running: true })],
            plan: [
              planItem({ id: "i-running", label: "ENG-43 · Ship release", href: "/w/acme/tickets/ENG-43", running: true, phase: "now" }),
              planItem({ id: "i-gone", label: "", href: null }),
            ],
          }),
        ],
      }),
    );

    const list = screen.getByRole("list", { name: en.dayPlan.teamListAria });
    expect(within(list).getByText(en.dayPlan.running)).toBeTruthy();
    expect(within(list).getByRole("link", { name: "ENG-43 · Ship release" })).toBeTruthy();
    expect(within(list).getByText(en.dayPlan.unavailable)).toBeTruthy();
    openTimeline();
    expect(screen.getByRole("button", { name: new RegExp(`^${en.dayPlan.running}, ${en.dayPlan.unavailable},`) })).toBeTruthy();
  });

  it("shows block details on focus or click, including times and an Open link, but no duration", () => {
    renderTeam(
      teamDay({
        rows: [
          row({
            blocks: [
              block(),
              block({
                id: "b-meeting",
                kind: "meeting",
                label: "Design sync",
                href: null,
                startMinute: 840,
                endMinute: 860,
              }),
            ],
          }),
        ],
      }),
    );
    expect(details().textContent).toBe(en.dayPlan.teamHint);
    openTimeline();

    const timelineBlock = screen.getByRole("button", { name: "ENG-42 · Fix login redirect, 09:00 to 10:00" });
    fireEvent.focus(timelineBlock);
    expect(details().textContent).toContain("ENG-42 · Fix login redirect");
    expect(details().textContent).toContain("09:00–10:00");
    expect(details().textContent).not.toContain("1h 00m");
    expect(within(details()).getByRole("link", { name: en.dayPlan.teamOpen }).getAttribute("href")).toBe("/w/acme/tickets/ENG-42");

    fireEvent.click(screen.getByRole("button", { name: "Design sync, 14:00 to 14:20" }));
    expect(details().textContent).toContain("Design sync");
    expect(details().textContent).toContain("14:00–14:20");
    expect(within(details()).queryByRole("link", { name: en.dayPlan.teamOpen })).toBeNull();
  });

  it("keeps short, upcoming and running blocks accessible with their full details", () => {
    renderTeam(
      teamDay({
        rows: [
          row({
            blocks: [
              block({ id: "short", label: "Quick check", startMinute: 600, endMinute: 620, upcoming: true }),
              block({ id: "live", label: "Live incident", startMinute: 720, endMinute: 780, running: true }),
            ],
          }),
        ],
      }),
    );

    openTimeline();
    const short = screen.getByRole("button", { name: "Quick check, 10:00 to 10:20" });
    expect(short.textContent).toBe("");
    expect(screen.getByRole("button", { name: `${en.dayPlan.running}, Live incident, 12:00 to 13:00` })).toBeTruthy();
  });

  it("folds blocks beyond three lanes and reveals them on Show less / +N more", () => {
    const overlapping = [0, 1, 2, 3].map((index) =>
      block({
        id: `overlap-${index}`,
        label: `Overlapping task ${index + 1}`,
        startMinute: 540,
        endMinute: 600,
      }),
    );
    renderTeam(teamDay({ rows: [row({ blocks: overlapping })] }));
    openTimeline();

    expect(screen.queryByRole("button", { name: "Overlapping task 4, 09:00 to 10:00" })).toBeNull();
    const more = screen.getByRole("button", { name: en.dayPlan.teamMore.replace("{count}", "1") });
    fireEvent.click(more);

    expect(screen.getByRole("button", { name: /Overlapping task 4, 09:00 to 10:00/ })).toBeTruthy();
    const less = screen.getByRole("button", { name: en.dayPlan.teamLess });
    fireEvent.click(less);
    expect(screen.getByRole("button", { name: en.dayPlan.teamMore.replace("{count}", "1") })).toBeTruthy();
  });
});

describe("empty states", () => {
  it("explains why the team view is empty when nobody uses Day plan", () => {
    renderTeam(teamDay({ rows: [] }));
    expect(screen.getByText(en.dayPlan.teamEmptyTitle)).toBeTruthy();
    expect(screen.getByText(en.dayPlan.teamEmptyBody)).toBeTruthy();
    expect(screen.queryByRole("list", { name: en.dayPlan.teamListAria })).toBeNull();
    expect(screen.queryByText(en.dayPlan.teamLegend.ticket)).toBeNull();
  });

  it("shows a skeleton while an empty day is being loaded", async () => {
    let resolveDay!: (value: Awaited<ReturnType<typeof teamDayAction>>) => void;
    teamDayAction.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDay = resolve;
        }),
    );
    renderTeam(teamDay({ rows: [] }));

    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.nextDay }));
    expect(document.querySelector('[data-slot="skeleton"]')).not.toBeNull();

    await act(async () => resolveDay({ ok: true, data: teamDay({ day: NEXT, rows: [] }) }));
    expect(document.querySelector('[data-slot="skeleton"]')).toBeNull();
    expect(screen.getByText(en.dayPlan.teamEmptyTitle)).toBeTruthy();
  });
});

describe("list tab and planned work", () => {
  it("opens on the list tab grouped now/next/done, with planned times and the unscheduled note", () => {
    renderTeam(
      teamDay({
        rows: [
          row({
            plan: [
              planItem({
                id: "i-now",
                label: "ENG-1 · Doing now",
                phase: "now",
                plannedStartsAt: `${DAY}T09:00:00Z`,
                plannedEndedAt: `${DAY}T10:00:00Z`,
              }),
              planItem({ id: "i-next", label: "ENG-2 · Up next", phase: "next" }),
              planItem({ id: "i-done", label: "ENG-3 · Finished", phase: "done" }),
            ],
          }),
        ],
      }),
    );

    expect(screen.getByRole("radio", { name: en.dayPlan.teamTabs.list })).toBeTruthy();
    expect(screen.getByRole("radio", { name: en.dayPlan.teamTabs.timeline })).toBeTruthy();
    // The list tab is the selected one; the timeline opens only when picked.
    expect(screen.getByRole("radio", { name: en.dayPlan.teamTabs.list }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: en.dayPlan.teamTabs.timeline }).getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(en.dayPlan.teamUnscheduledNote)).toBeTruthy();

    const list = screen.getByRole("list", { name: en.dayPlan.teamListAria });
    for (const phase of ["now", "next", "done"] as const) {
      expect(within(list).getByText(en.dayPlan.teamPhase[phase])).toBeTruthy();
    }
    expect(within(list).getByRole("link", { name: "ENG-1 · Doing now" })).toBeTruthy();
    expect(within(list).getByText("09:00–10:00")).toBeTruthy();
    const headings = [en.dayPlan.teamPhase.now, en.dayPlan.teamPhase.next, en.dayPlan.teamPhase.done].map((text) =>
      within(list).getByText(text),
    );
    expect(list.textContent?.indexOf(headings[0]?.textContent ?? "")).toBeLessThan(
      list.textContent?.indexOf(headings[1]?.textContent ?? ""),
    );
    expect(list.textContent?.indexOf(headings[1]?.textContent ?? "")).toBeLessThan(
      list.textContent?.indexOf(headings[2]?.textContent ?? ""),
    );
  });

  it("shows a plain-text item as plain label and a blocker with its reason in the list", () => {
    renderTeam(
      teamDay({
        rows: [
          row({
            plan: [
              planItem({
                id: "i-text",
                label: "support rotation",
                href: null,
                phase: "now",
                blocked: true,
                blockerReason: "Waiting on access",
              }),
            ],
          }),
        ],
      }),
    );

    const list = screen.getByRole("list", { name: en.dayPlan.teamListAria });
    expect(within(list).getByText("support rotation")).toBeTruthy();
    expect(within(list).queryByRole("link", { name: "support rotation" })).toBeNull();
    expect(within(list).getByText(/Waiting on access/)).toBeTruthy();
    expect(within(list).getByText(new RegExp(en.dayPlan.blocked))).toBeTruthy();
  });

  it("draws planned blocks dashed and labelled unlike started work", () => {
    renderTeam(
      teamDay({
        rows: [
          row({
            blocks: [
              block({ id: "actual", label: "Actual work", startMinute: 480, endMinute: 540 }),
              block({ id: "planned", label: "Planned work", startMinute: 660, endMinute: 720, planned: true, upcoming: true }),
            ],
            plan: [],
          }),
        ],
      }),
    );
    openTimeline();

    const planned = screen.getByRole("button", { name: `${en.dayPlan.teamLegend.planned}, Planned work, 11:00 to 12:00` });
    expect(planned.className).toContain("border-dashed");
    expect(screen.getByRole("button", { name: "Actual work, 08:00 to 09:00" }).className).not.toContain("border-dashed");
    fireEvent.click(planned);
    expect(details().textContent).toContain(en.dayPlan.teamLegend.planned);
    expect(details().textContent).toContain("11:00–12:00");
  });
});

describe("localization and long names", () => {
  it("localizes controls, legend, hint and empty state in Japanese", () => {
    renderTeam(teamDay({ rows: [] }), DAY, "ja");
    expect(screen.getByRole("button", { name: ja.dayPlan.previousDay })).toBeTruthy();
    expect(screen.getByRole("button", { name: ja.dayPlan.nextDay })).toBeTruthy();
    expect(screen.getByRole("button", { name: ja.dayPlan.teamRefresh })).toBeTruthy();
    expect(screen.getByLabelText(ja.dayPlan.pickDay)).toBeTruthy();
    expect(screen.getByText(ja.dayPlan.teamTimeZone.replace("{zone}", "UTC"))).toBeTruthy();
    expect(screen.getByText(ja.dayPlan.teamEmptyTitle)).toBeTruthy();
    expect(screen.getByText(ja.dayPlan.teamEmptyBody)).toBeTruthy();

    cleanup();
    renderTeam(teamDay(), DAY, "ja");
    expect(screen.getByRole("radio", { name: ja.dayPlan.teamTabs.list })).toBeTruthy();
    expect(screen.getByRole("list", { name: ja.dayPlan.teamListAria })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ENG-42 · Fix login redirect" })).toBeTruthy();
    openTimeline("ja");
    expect(screen.getByText(ja.dayPlan.teamLegend.ticket)).toBeTruthy();
    expect(screen.getByText(ja.dayPlan.teamLegend.planned)).toBeTruthy();
    expect(screen.getByText(ja.dayPlan.teamLegend.now)).toBeTruthy();
    expect(screen.getByText(ja.dayPlan.teamHint)).toBeTruthy();
  });

  it("keeps long member names and task titles intact while truncating them visually", () => {
    const name = "Bartholomew Maximilian von Habsburg-Lothringen";
    const jobTitle = "Principal Staff Infrastructure Reliability Engineer";
    const label = `ENG-1234 · ${"Investigate intermittent timeout ".repeat(4).trim()}`;
    renderTeam(
      teamDay({
        rows: [
          row({
            name,
            title: jobTitle,
            blocks: [block({ label })],
            plan: [planItem({ label, href: "/w/acme/tickets/ENG-1234" })],
          }),
        ],
      }),
    );

    expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    expect(screen.getAllByText(jobTitle)[0]?.className).toContain("truncate");
    expect(screen.getByRole("link", { name: label }).textContent).toBe(label);
    openTimeline();
    expect(screen.getAllByText(name)[0]?.className).toContain("truncate");
    expect(screen.getByRole("button", { name: `${label}, 09:00 to 10:00` })).toBeTruthy();
  });
});

describe("when it loads", () => {
  const mount = (node: React.ReactNode) =>
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        {node}
      </NextIntlClientProvider>,
    );

  afterEach(() => vi.useRealTimers());

  it("shows a skeleton and reads the day without initial data", async () => {
    mount(<Harness today={DAY} />);
    expect(document.querySelector('[data-slot="skeleton"]')).not.toBeNull();
    expect(await screen.findByRole("list", { name: en.dayPlan.teamListAria })).toBeTruthy();
    expect(teamDayAction).toHaveBeenCalledWith({ workspaceId: "ws-1", day: DAY });
  });

  it("neither reads nor refreshes while inactive", () => {
    vi.useFakeTimers();
    mount(<Harness today={DAY} active={false} />);
    act(() => void vi.advanceTimersByTime(180_000));
    expect(teamDayAction).not.toHaveBeenCalled();
  });
});

describe("current time line", () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date(`${DAY}T13:07:00Z`) }));
  afterEach(() => vi.useRealTimers());

  it("labels the line on today and moves it each minute", () => {
    renderTeam();
    openTimeline();
    expect(document.querySelector("[data-now-label]")?.textContent).toBe("13:07");
    expect(document.querySelector("[data-now-line]")).not.toBeNull();
    act(() => void vi.advanceTimersByTime(60_000));
    expect(document.querySelector("[data-now-label]")?.textContent).toBe("13:08");
  });

  it("draws nothing on another day", () => {
    renderTeam(teamDay({ day: PREV }));
    openTimeline();
    expect(document.querySelector("[data-now-line]")).toBeNull();
    expect(document.querySelector("[data-now-label]")).toBeNull();
  });
});

describe("timeline zoom", () => {
  beforeEach(() => window.localStorage.clear());

  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  const zoom = () => Number(document.querySelector("[data-zoom]")?.getAttribute("data-zoom"));

  it("stays between Fit and 12 times, with finer hour labels", () => {
    renderTeam();
    openTimeline();
    expect(button(en.dayPlan.teamZoomOut).disabled).toBe(true);
    expect(screen.queryByText("01")).toBeNull();

    fireEvent.click(button(en.dayPlan.teamZoomIn));
    fireEvent.click(button(en.dayPlan.teamZoomIn));
    expect(screen.getByText("01")).toBeTruthy();
    expect(screen.queryByText("00:30")).toBeNull();

    for (let i = 0; i < 6; i += 1) fireEvent.click(button(en.dayPlan.teamZoomIn));
    expect(zoom()).toBe(12);
    expect(button(en.dayPlan.teamZoomIn).disabled).toBe(true);
    expect(screen.getByText("00:30")).toBeTruthy();

    fireEvent.click(button(en.dayPlan.teamZoomFit));
    expect(zoom()).toBe(1);
  });

  it("labels a short block once it is wide enough", () => {
    renderTeam(teamDay({ rows: [row({ blocks: [block({ label: "Quick check", startMinute: 600, endMinute: 620 })] })] }));
    openTimeline();
    const short = screen.getByRole("button", { name: "Quick check, 10:00 to 10:20" });
    expect(short.textContent).toBe("");
    for (let i = 0; i < 3; i += 1) fireEvent.click(button(en.dayPlan.teamZoomIn));
    expect(short.textContent).toBe("Quick check");
  });

  it("zooms on Ctrl + wheel only, and remembers the level", () => {
    renderTeam();
    openTimeline();
    const box = document.querySelector("[data-zoom]") as HTMLElement;
    fireEvent.wheel(box, { deltaY: -100 });
    expect(zoom()).toBe(1);
    fireEvent.wheel(box, { deltaY: -100, ctrlKey: true });
    const level = zoom();
    expect(level).toBeGreaterThan(1);
    cleanup();
    renderTeam();
    expect(zoom()).toBe(level);
  });
});
