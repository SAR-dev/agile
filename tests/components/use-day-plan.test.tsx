// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDayPlan } from "@/components/day-plan/use-day-plan";
import type { DailyReport } from "@/lib/day-plan/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  report: vi.fn(),
  add: vi.fn(),
  addText: vi.fn(),
  carry: vi.fn(),
  remove: vi.fn(),
  move: vi.fn(),
  update: vi.fn(),
  hide: vi.fn(),
  hideMeeting: vi.fn(),
  start: vi.fn(),
  end: vi.fn(),
  editSession: vi.fn(),
  deleteSession: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/app/actions/day-plan", () => ({
  dayPlanReportAction: (input: unknown) => mocks.report(input),
  addDayPlanItemAction: (input: unknown) => mocks.add(input),
  addDayPlanTextItemAction: (input: unknown) => mocks.addText(input),
  carryOverDayPlanAction: (input: unknown) => mocks.carry(input),
  deleteDayPlanSessionAction: (input: unknown) => mocks.deleteSession(input),
  editDayPlanSessionAction: (input: unknown) => mocks.editSession(input),
  endDayPlanSessionAction: (input: unknown) => mocks.end(input),
  hideDayPlanItemAction: (input: unknown) => mocks.hide(input),
  hideDayPlanMeetingAction: (input: unknown) => mocks.hideMeeting(input),
  moveDayPlanItemAction: (input: unknown) => mocks.move(input),
  removeDayPlanItemAction: (input: unknown) => mocks.remove(input),
  startDayPlanSessionAction: (input: unknown) => mocks.start(input),
  updateDayPlanItemAction: (input: unknown) => mocks.update(input),
}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

const report = (day = "2026-01-05"): DailyReport => ({
  day,
  userId: "u1",
  timeZone: "UTC",
  items: [],
  meetings: [],
  carryover: [],
  carryoverFrom: null,
});

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={{ dayPlan: en.dayPlan }}>
    {children}
  </NextIntlClientProvider>
);
const mount = () => renderHook(() => useDayPlan("w1", report()), { wrapper });

beforeEach(() => {
  vi.clearAllMocks();
  for (const mock of [
    mocks.add,
    mocks.addText,
    mocks.carry,
    mocks.remove,
    mocks.move,
    mocks.update,
    mocks.hide,
    mocks.hideMeeting,
    mocks.start,
    mocks.end,
    mocks.editSession,
    mocks.deleteSession,
  ]) {
    mock.mockResolvedValue({ ok: true, data: {} });
  }
  mocks.report.mockResolvedValue({ ok: true, data: report("2026-01-06") });
});

afterEach(() => cleanup());

describe("useDayPlan", () => {
  it("reloads the chosen day and replaces the report", async () => {
    const { result } = mount();
    await act(async () => result.current.reload("2026-01-06"));
    expect(mocks.report).toHaveBeenCalledWith({ workspaceId: "w1", day: "2026-01-06" });
    expect(result.current.report.day).toBe("2026-01-06");
  });

  it("ignores a slower earlier reload answer", async () => {
    let release: ((value: unknown) => void) | null = null;
    mocks.report.mockImplementationOnce(
      () =>
        new Promise<unknown>((resolve) => {
          release = resolve;
        }),
    );
    mocks.report.mockResolvedValueOnce({ ok: true, data: report("2026-01-07") });
    const { result } = mount();
    let first!: Promise<void>;
    act(() => {
      first = result.current.reload("2026-01-06");
    });
    await act(async () => result.current.reload("2026-01-07"));
    expect(result.current.report.day).toBe("2026-01-07");
    (release as ((value: unknown) => void) | null)?.({ ok: true, data: report("2026-01-06") });
    await act(async () => {
      await first;
    });
    expect(result.current.report.day).toBe("2026-01-07");
  });

  it("toasts the server message when a reload fails", async () => {
    mocks.report.mockResolvedValueOnce({ ok: false, error: { message: "No day" } });
    const { result } = mount();
    await act(async () => result.current.reload());
    expect(mocks.toastError).toHaveBeenCalledWith("No day");
  });

  it("toasts saveFailed when a reload throws", async () => {
    mocks.report.mockRejectedValueOnce(new Error("network"));
    const { result } = mount();
    await act(async () => result.current.reload());
    expect(mocks.toastError).toHaveBeenCalledWith(en.dayPlan.saveFailed);
  });

  it("runs a mutation, reloads afterwards and returns success", async () => {
    const { result } = mount();
    let ok = false;
    await act(async () => {
      ok = await result.current.actions.start("i1");
    });
    expect(ok).toBe(true);
    expect(mocks.start).toHaveBeenCalledWith({ workspaceId: "w1", itemId: "i1" });
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(result.current.busy).toBeNull();
  });

  it("reports a failed mutation with the server message and still reloads", async () => {
    mocks.remove.mockResolvedValueOnce({ ok: false, error: { message: "Locked" } });
    const { result } = mount();
    let ok = true;
    await act(async () => {
      ok = await result.current.actions.remove("i1");
    });
    expect(ok).toBe(false);
    expect(mocks.toastError).toHaveBeenCalledWith("Locked");
    expect(mocks.report).toHaveBeenCalledTimes(1);
  });

  it("uses the busy label when a failed mutation carries no message", async () => {
    mocks.hide.mockResolvedValueOnce({ ok: false });
    const { result } = mount();
    await act(async () => result.current.actions.hide("i1", true));
    expect(mocks.toastError).toHaveBeenCalledWith("hide");
  });

  it("toasts saveFailed when a mutation throws and skips the reload", async () => {
    mocks.move.mockRejectedValueOnce(new Error("network"));
    const { result } = mount();
    let ok = true;
    await act(async () => {
      ok = await result.current.actions.move("i1", "a", null);
    });
    expect(ok).toBe(false);
    expect(mocks.toastError).toHaveBeenCalledWith(en.dayPlan.saveFailed);
    expect(mocks.report).not.toHaveBeenCalled();
  });

  it("wires every remaining action to its server call", async () => {
    const { result } = mount();
    const started = new Date("2026-01-05T09:00:00Z");
    await act(async () => {
      await result.current.actions.end("s1");
      await result.current.actions.note("i1", "hello");
      await result.current.actions.status("i1", "done");
      await result.current.actions.editSession("s1", { startedAt: started });
      await result.current.actions.plan("i1", { plannedStartsAt: started, plannedEndedAt: new Date("2026-01-05T10:00:00Z") });
      await result.current.actions.block("i1", { blocked: true, blockerReason: "Waiting" });
      await result.current.actions.addText("support rotation", true);
      await result.current.actions.deleteSession("s1");
      await result.current.actions.carry("2026-01-04", "2026-01-04" as never);
      await result.current.actions.hideMeeting("m1", true);
      await result.current.actions.add("ticket", "t1", false);
    });
    expect(mocks.end).toHaveBeenCalledWith({ workspaceId: "w1", sessionId: "s1" });
    expect(mocks.update).toHaveBeenCalledWith({ workspaceId: "w1", itemId: "i1", note: "hello" });
    expect(mocks.update).toHaveBeenCalledWith({ workspaceId: "w1", itemId: "i1", status: "done" });
    // Only the changed field is sent: no endedAt key leaves the stored end exact.
    expect(mocks.editSession).toHaveBeenCalledWith({ workspaceId: "w1", sessionId: "s1", startedAt: started });
    expect(mocks.editSession.mock.calls[0]?.[0]).not.toHaveProperty("endedAt");
    expect(mocks.update).toHaveBeenCalledWith({
      workspaceId: "w1",
      itemId: "i1",
      plannedStartsAt: started,
      plannedEndedAt: new Date("2026-01-05T10:00:00Z"),
    });
    expect(mocks.deleteSession).toHaveBeenCalledWith({ workspaceId: "w1", sessionId: "s1" });
    expect(mocks.carry).toHaveBeenCalledWith({ workspaceId: "w1", fromDay: "2026-01-04", toDay: "2026-01-04" });
    expect(mocks.hideMeeting).toHaveBeenCalledWith({ workspaceId: "w1", meetingId: "m1", day: "2026-01-05", hidden: true });
    expect(mocks.add).toHaveBeenCalledWith({ workspaceId: "w1", day: "2026-01-05", sourceType: "ticket", sourceId: "t1", hidden: false });
    expect(mocks.update).toHaveBeenCalledWith({ workspaceId: "w1", itemId: "i1", blocked: true, blockerReason: "Waiting" });
    expect(mocks.addText).toHaveBeenCalledWith({ workspaceId: "w1", day: "2026-01-05", text: "support rotation", hidden: true });
    await waitFor(() => expect(result.current.busy).toBeNull());
  });

  it("exposes setReport for optimistic updates", async () => {
    const { result } = mount();
    act(() => result.current.setReport(report("2026-01-09") as never));
    expect(result.current.report.day).toBe("2026-01-09");
  });
});
