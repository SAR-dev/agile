// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const { teamDayAction } = vi.hoisted(() => ({ teamDayAction: vi.fn() }));
vi.mock("@/app/actions/day-plan", () => ({ teamDayAction }));

import { TeamView } from "@/components/day-plan/team-view";
import type { TeamBlock, TeamDay, TeamRow } from "@/lib/day-plan/team";
import type { PlanItemView } from "@/lib/day-plan/types";

const DAY = "2026-12-24";
const NEXT = "2026-12-25";
const PREV = "2026-12-23";

function planItem(overrides: Partial<PlanItemView> = {}): PlanItemView {
  return {
    id: "i-1",
    day: DAY,
    sourceType: "ticket",
    sourceId: "t-1",
    source: { id: "t-1", target: "ENG-42 · Fix login redirect", href: "/w/acme/tickets/ENG-42" },
    status: "planned",
    note: null,
    hidden: false,
    rank: "a0",
    sessions: [{ id: "s-1", startedAt: `${DAY}T09:00:00Z`, endedAt: `${DAY}T10:00:00Z`, seconds: 3600, flagged: false }],
    seconds: 3600,
    carried: false,
    rolledOver: false,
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
    ...overrides,
  };
}

function row(overrides: Partial<TeamRow> = {}): TeamRow {
  return {
    userId: "u-ada",
    name: "Ada Lovelace",
    title: "Engineer",
    seconds: 3900,
    running: 0,
    blocks: [block()],
    plan: [planItem()],
    ...overrides,
  };
}

function teamDay(overrides: Partial<TeamDay> = {}): TeamDay {
  return { day: DAY, timeZone: "UTC", rows: [row()], ...overrides };
}

function renderTeam(initial = teamDay(), today = DAY, locale: "en" | "ja" = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "ja" ? ja : en}>
      <TeamView workspaceId="ws-1" initial={initial} today={today} />
    </NextIntlClientProvider>,
  );
}

const details = () => document.querySelector('[aria-live="polite"]') as HTMLElement;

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
  it("renders the legend, person column, hour axis and a member's plan with status and duration", () => {
    renderTeam(
      teamDay({
        rows: [
          row(),
          row({
            userId: "u-mo",
            name: "Mo Tanaka",
            title: null,
            seconds: 1800,
            blocks: [],
            plan: [],
          }),
        ],
      }),
    );

    for (const key of ["ticket", "page", "meeting", "now"] as const) {
      expect(screen.getByText(en.dayPlan.teamLegend[key])).toBeTruthy();
    }
    expect(screen.getByText(en.dayPlan.teamPersonColumn)).toBeTruthy();
    for (const hour of ["00", "03", "06", "09", "12", "15", "18", "21", "24"]) {
      expect(screen.getByText(hour)).toBeTruthy();
    }

    const list = screen.getByRole("list", { name: en.dayPlan.teamListAria });
    expect(within(list).getAllByText("Ada Lovelace")).toHaveLength(1);
    expect(within(list).getAllByText("Engineer")).toHaveLength(1);
    expect(within(list).getAllByText("1h 05m")).toHaveLength(1);
    expect(within(list).getByRole("link", { name: "ENG-42 · Fix login redirect" }).getAttribute("href")).toBe("/w/acme/tickets/ENG-42");
    expect(within(list).getByText("1h 00m")).toBeTruthy();
    expect(within(list).getByText("Mo Tanaka")).toBeTruthy();
    expect(within(list).getByText(en.dayPlan.teamNoTitle)).toBeTruthy();
    expect(within(list).getByText(en.dayPlan.teamNoPlan)).toBeTruthy();
  });

  it("marks running plan items and replaces missing sources with Unavailable", () => {
    renderTeam(
      teamDay({
        rows: [
          row({
            blocks: [block({ label: "", href: null, running: true })],
            plan: [
              planItem({
                id: "i-running",
                source: { id: "t-2", target: "ENG-43 · Ship release", href: "/w/acme/tickets/ENG-43" },
                sessions: [{ id: "s-2", startedAt: `${DAY}T09:00:00Z`, endedAt: null, seconds: 600, flagged: false }],
                seconds: 600,
              }),
              planItem({ id: "i-gone", source: null, sessions: [] }),
            ],
          }),
        ],
      }),
    );

    const list = screen.getByRole("list", { name: en.dayPlan.teamListAria });
    expect(within(list).getByText(en.dayPlan.running)).toBeTruthy();
    expect(within(list).getByRole("link", { name: "ENG-43 · Ship release" })).toBeTruthy();
    expect(within(list).getByText(en.dayPlan.unavailable)).toBeTruthy();
    expect(screen.getByRole("button", { name: new RegExp(`^${en.dayPlan.running}, ${en.dayPlan.unavailable},`) })).toBeTruthy();
  });

  it("shows block details on focus or click, including times, duration and an Open link", () => {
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

    const timelineBlock = screen.getByRole("button", { name: "ENG-42 · Fix login redirect, 09:00 to 10:00, 1h 00m" });
    fireEvent.focus(timelineBlock);
    expect(details().textContent).toContain("ENG-42 · Fix login redirect");
    expect(details().textContent).toContain("09:00–10:00");
    expect(details().textContent).toContain("1h 00m");
    expect(within(details()).getByRole("link", { name: en.dayPlan.teamOpen }).getAttribute("href")).toBe("/w/acme/tickets/ENG-42");

    fireEvent.click(screen.getByRole("button", { name: "Design sync, 14:00 to 14:20, 20m 00s" }));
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

    const short = screen.getByRole("button", { name: "Quick check, 10:00 to 10:20, 20m 00s" });
    expect(short.textContent).toBe("");
    expect(screen.getByRole("button", { name: `${en.dayPlan.running}, Live incident, 12:00 to 13:00, 1h 00m` })).toBeTruthy();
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

    expect(screen.queryByRole("button", { name: "Overlapping task 4, 09:00 to 10:00, 1h 00m" })).toBeNull();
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
    expect(screen.getByText(ja.dayPlan.teamLegend.ticket)).toBeTruthy();
    expect(screen.getByText(ja.dayPlan.teamLegend.now)).toBeTruthy();
    expect(screen.getByRole("list", { name: ja.dayPlan.teamListAria })).toBeTruthy();
    expect(screen.getByText(ja.dayPlan.teamHint)).toBeTruthy();
    expect(screen.getByRole("link", { name: "ENG-42 · Fix login redirect" })).toBeTruthy();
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
            plan: [planItem({ source: { id: "t-long", target: label, href: "/w/acme/tickets/ENG-1234" } })],
          }),
        ],
      }),
    );

    expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    expect(screen.getAllByText(name)[0]?.className).toContain("truncate");
    expect(screen.getAllByText(jobTitle)[0]?.className).toContain("truncate");
    expect(screen.getByRole("link", { name: label }).textContent).toBe(label);
    expect(screen.getByRole("button", { name: `${label}, 09:00 to 10:00, 1h 00m` })).toBeTruthy();
  });
});

describe("restricted-project title masking", () => {
  // Bug (security audit P8): sourcesFor() resolves another person's items with
  // the owner's access, so a member without access to a restricted project
  // still receives its title in TeamBlock.label and PlanItemView.source.target,
  // which TeamView renders verbatim instead of "Unavailable".
  it.fails("does not reveal a restricted project's title in blocks or the plan list", () => {
    const secret = "SEC-7 · Confidential launch plan";
    renderTeam(
      teamDay({
        rows: [
          row({
            blocks: [block({ label: secret, href: "/w/acme/tickets/SEC-7" })],
            plan: [planItem({ source: { id: "t-secret", target: secret, href: "/w/acme/tickets/SEC-7" } })],
          }),
        ],
      }),
    );

    expect(screen.queryByText(secret)).toBeNull();
    expect(screen.queryByRole("link", { name: secret })).toBeNull();
    expect(screen.getAllByText(en.dayPlan.unavailable).length).toBeGreaterThan(0);
  });
});
