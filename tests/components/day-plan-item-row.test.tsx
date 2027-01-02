// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DayPlanItemRow } from "@/components/day-plan/day-plan-item-row";
import type { BlockerPatch, PlanItemView, PlannedPatch, SessionEditPatch, SessionView } from "@/lib/day-plan/types";
import en from "@/messages/en.json";

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

function actions(overrides: Partial<ReturnType<typeof makeActions>> = {}) {
  return makeActions(overrides);
}
function makeActions(
  overrides: Partial<{
    onStart: () => void;
    onEnd: (id: string) => void;
    onHide: (hidden: boolean) => void;
    onRemove: () => void;
    onMoveUp: () => void;
    onMoveDown: () => void;
    onDone: (done: boolean) => void;
    onNote: (note: string | null) => void;
    onEditSession: (id: string, patch: SessionEditPatch) => void;
    onDeleteSession: (id: string) => void;
    onPlanned: (patch: PlannedPatch) => void;
    onBlock: (patch: BlockerPatch) => void;
    first: boolean;
    last: boolean;
    busy: boolean;
    canStart: boolean;
  }> = {},
) {
  return {
    onStart: vi.fn(),
    onEnd: vi.fn(),
    onHide: vi.fn(),
    onRemove: vi.fn(),
    onMoveUp: vi.fn(),
    onMoveDown: vi.fn(),
    onDone: vi.fn(),
    onNote: vi.fn(),
    onEditSession: vi.fn(),
    onDeleteSession: vi.fn(),
    onPlanned: vi.fn(),
    onBlock: vi.fn(),
    first: false,
    last: false,
    busy: false,
    canStart: true,
    ...overrides,
  };
}

function item(overrides: Partial<PlanItemView> = {}): PlanItemView {
  return {
    id: "item-1",
    day: "2026-12-29",
    sourceType: "ticket",
    sourceId: "ticket-1",
    source: { id: "ticket-1", target: "ENG-1 · Fix login", href: "/w/demo/tickets/ENG-1" },
    status: "planned",
    note: null,
    plannedStartsAt: null,
    plannedEndedAt: null,
    plainText: null,
    blocked: false,
    blockerReason: null,
    hidden: false,
    rank: "a0",
    sessions: [],
    carried: false,
    rolledOver: false,
    ...overrides,
  };
}

const session = (overrides: Partial<SessionView> = {}): SessionView => ({
  id: "s-1",
  startedAt: "2026-12-29T10:00:00.000Z",
  endedAt: "2026-12-29T10:30:00.000Z",
  flagged: false,
  ...overrides,
});

afterEach(() => cleanup());

describe("DayPlanItemRow", () => {
  it("marks an item done, disables controls while busy, and shows its source link", () => {
    const acts = actions({ busy: true });
    render(wrap(<DayPlanItemRow item={item()} timeZone="UTC" actions={acts} />));
    expect(screen.getByRole("link", { name: "ENG-1 · Fix login" }).getAttribute("href")).toBe("/w/demo/tickets/ENG-1");
    fireEvent.click(screen.getByRole("checkbox", { name: en.dayPlan.markDone }));
    expect(acts.onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: en.dayPlan.start }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.start }));
    expect(acts.onStart).not.toHaveBeenCalled();
  });

  it("starts and ends a work session", () => {
    const acts = actions();
    const { rerender } = render(wrap(<DayPlanItemRow item={item()} timeZone="UTC" actions={acts} />));
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.start }));
    expect(acts.onStart).toHaveBeenCalledTimes(1);
    rerender(wrap(<DayPlanItemRow item={item({ sessions: [session({ endedAt: null })] })} timeZone="UTC" actions={acts} />));
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.stop }));
    expect(acts.onEnd).toHaveBeenCalledWith("s-1");
  });

  it("always shows flagged over-long sessions and lets the user reveal normal ones", () => {
    const flagged = item({ sessions: [session({ flagged: true })] });
    const { rerender } = render(wrap(<DayPlanItemRow item={flagged} timeZone="UTC" actions={actions()} />));
    expect(screen.getAllByText(en.dayPlan.flagged).length).toBeGreaterThan(0);
    expect(screen.getByText(/10:00/)).toBeTruthy();
    const normal = item({ sessions: [session()] });
    rerender(wrap(<DayPlanItemRow item={normal} timeZone="UTC" actions={actions()} />));
    expect(screen.queryByText(/10:00/)).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: en.dayPlan.showSessions.replace("{count}", "1") }));
    expect(screen.getByText(/10:00/)).toBeTruthy();
  });

  it("edits a session in 30-minute steps, sending only the changed field, and shows no durations", async () => {
    const acts = actions();
    render(wrap(<DayPlanItemRow item={item({ sessions: [session({ flagged: true })] })} timeZone="UTC" actions={acts} />));
    // No duration labels anywhere: not on the row, not on the session line.
    expect(screen.queryByText(/\d+h \d+m/)).toBeNull();
    expect(screen.queryByText(/\d+m \d+s/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.editSession }));
    const start = await screen.findByLabelText(en.dayPlan.sessionDialog.startedAt);
    const end = screen.getByLabelText(en.dayPlan.sessionDialog.endedAt);
    expect(start.getAttribute("step")).toBe("1800");
    expect(end.getAttribute("step")).toBe("1800");
    expect((start as HTMLInputElement).value).toBe("2026-12-29T10:00");

    fireEvent.change(start, { target: { value: "2026-12-29T09:30" } });
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.sessionDialog.save }));
    expect(acts.onEditSession).toHaveBeenCalledWith("s-1", { startedAt: new Date("2026-12-29T09:30:00.000Z") });
    const calls = (acts.onEditSession as unknown as { mock: { calls: [string, SessionEditPatch][] } }).mock.calls;
    expect(calls[0]?.[1]).not.toHaveProperty("endedAt");
  });

  it("shows the planned time, edits it in 30-minute steps, and clears it", async () => {
    const acts = actions();
    const planned = item({ plannedStartsAt: "2026-12-29T09:00:00.000Z", plannedEndedAt: "2026-12-29T10:00:00.000Z" });
    render(wrap(<DayPlanItemRow item={planned} timeZone="UTC" actions={acts} />));
    expect(screen.getByText(new RegExp(en.dayPlan.plannedTime))).toBeTruthy();

    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.dayPlan.plannedTime }));
    const start = await screen.findByLabelText(en.dayPlan.plannedDialog.startsAt);
    const end = screen.getByLabelText(en.dayPlan.plannedDialog.endsAt);
    expect(start.getAttribute("step")).toBe("1800");
    expect((start as HTMLInputElement).value).toBe("2026-12-29T09:00");
    fireEvent.change(end, { target: { value: "2026-12-29T11:00" } });
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.plannedDialog.save }));
    expect(acts.onPlanned).toHaveBeenCalledWith({
      plannedStartsAt: new Date("2026-12-29T09:00:00.000Z"),
      plannedEndedAt: new Date("2026-12-29T11:00:00.000Z"),
    });

    // Clearing sends both nulls.
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.dayPlan.plannedTime }));
    fireEvent.click(await screen.findByRole("button", { name: en.dayPlan.plannedDialog.clear }));
    expect(acts.onPlanned).toHaveBeenLastCalledWith({ plannedStartsAt: null, plannedEndedAt: null });
  });

  it("renders a plain-text item as text, and sets and clears its blocker", async () => {
    const acts = actions();
    const textItem = item({
      sourceType: "text",
      sourceId: "text-1",
      plainText: "support rotation",
      source: { id: "text-1", target: "support rotation", href: "" },
    });
    const { rerender } = render(wrap(<DayPlanItemRow item={textItem} timeZone="UTC" actions={acts} />));
    expect(screen.getByText("support rotation")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "support rotation" })).toBeNull();
    expect(screen.queryByText(en.dayPlan.unavailable)).toBeNull();

    // Mark blocked with a reason.
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.dayPlan.markBlocked }));
    const reason = await screen.findByLabelText(en.dayPlan.blockerDialog.reasonLabel);
    fireEvent.change(reason, { target: { value: "  Waiting on access  " } });
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.blockerDialog.save }));
    expect(acts.onBlock).toHaveBeenCalledWith({ blocked: true, blockerReason: "Waiting on access" });

    // A blocked item shows its reason on the row, and clearing drops it.
    rerender(
      wrap(<DayPlanItemRow item={{ ...textItem, blocked: true, blockerReason: "Waiting on access" }} timeZone="UTC" actions={acts} />),
    );
    expect(screen.getByText(/Waiting on access/)).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.dayPlan.clearBlocker }));
    fireEvent.click(await screen.findByRole("button", { name: en.dayPlan.blockerDialog.clear }));
    expect(acts.onBlock).toHaveBeenLastCalledWith({ blocked: false, blockerReason: null });
  });

  it("edits and clears a note from the row", async () => {
    const acts = actions();
    const acts2 = actions();
    const { rerender } = render(wrap(<DayPlanItemRow item={item({ note: "Earlier note" })} timeZone="UTC" actions={acts} />));
    fireEvent.click(screen.getByRole("button", { name: "Earlier note" }));
    const input = await screen.findByRole("textbox", { name: en.dayPlan.notePlaceholder });
    fireEvent.change(input, { target: { value: "  Check BOM  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(acts.onNote).toHaveBeenCalledWith("Check BOM");
    rerender(wrap(<DayPlanItemRow item={item({ note: "Earlier note" })} timeZone="UTC" actions={acts2} />));
    fireEvent.click(screen.getByRole("button", { name: "Earlier note" }));
    const clear = await screen.findByRole("textbox", { name: en.dayPlan.notePlaceholder });
    fireEvent.change(clear, { target: { value: "" } });
    fireEvent.blur(clear);
    expect(acts2.onNote).toHaveBeenCalledWith(null);
  });

  it("hides, reorders and removes an item from the menu", async () => {
    const acts = actions({ first: true });
    render(wrap(<DayPlanItemRow item={item()} timeZone="UTC" actions={acts} />));
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.dayPlan.hide }));
    expect(acts.onHide).toHaveBeenCalledWith(true);
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.dayPlan.moveDown }));
    expect(acts.onMoveDown).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    const up = await screen.findByRole("menuitem", { name: en.dayPlan.moveUp });
    expect(up.getAttribute("data-disabled")).toBe("");
    fireEvent.click(screen.getByRole("menuitem", { name: en.dayPlan.remove }));
    expect(acts.onRemove).toHaveBeenCalledTimes(1);
  });

  it("asks for confirmation before removing an item with logged time", async () => {
    const acts = actions();
    render(wrap(<DayPlanItemRow item={item({ sessions: [session()] })} timeZone="UTC" actions={acts} />));
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: en.dayPlan.remove }));
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.removeDialog.cancel }));
    expect(acts.onRemove).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    fireEvent.click(screen.getByRole("menuitem", { name: en.dayPlan.remove }));
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.remove }));
    expect(acts.onRemove).toHaveBeenCalledTimes(1);
  });

  it("never offers removal for a carried-over item and handles a missing source", () => {
    render(wrap(<DayPlanItemRow item={item({ carried: true, source: null })} timeZone="UTC" actions={actions()} />));
    expect(screen.getByText(en.dayPlan.unavailable)).toBeTruthy();
    expect(screen.getByText(en.dayPlan.fromDay.replace("{day}", "2026-12-29"))).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("button", { name: en.dayPlan.moreActions }), { key: "Enter" });
    expect(screen.queryByRole("menuitem", { name: en.dayPlan.remove })).toBeNull();
  });
});
