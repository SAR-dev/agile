// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDayPlanSource } from "@/components/day-plan/use-day-plan-source";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  notice: vi.fn(),
  running: vi.fn(),
  add: vi.fn(),
  start: vi.fn(),
  end: vi.fn(),
  requestNotice: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/app/actions/day-plan", () => ({
  dayPlanNoticeAction: (input: unknown) => mocks.notice(input),
  runningDayPlanSourceAction: (input: unknown) => mocks.running(input),
  addDayPlanItemAction: (input: unknown) => mocks.add(input),
  startDayPlanForSourceAction: (input: unknown) => mocks.start(input),
  endDayPlanSessionAction: (input: unknown) => mocks.end(input),
}));
vi.mock("@/components/day-plan/notice-request", () => ({ requestNotice: () => mocks.requestNotice() }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: mocks.toastSuccess } }));

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={{ dayPlan: en.dayPlan }}>
    {children}
  </NextIntlClientProvider>
);

const session = { id: "s1", startedAt: "2026-01-01T09:00:00Z", endedAt: null } as never;
const mount = (trackRunning = false) => renderHook(() => useDayPlanSource("w1", "ticket", "t1", { trackRunning }), { wrapper });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.notice.mockResolvedValue({ ok: true, data: { seen: true } });
  mocks.requestNotice.mockResolvedValue(true);
  mocks.running.mockResolvedValue({ ok: true, data: { session } });
  mocks.add.mockResolvedValue({ ok: true, data: {} });
  mocks.start.mockResolvedValue({ ok: true, data: { session } });
  mocks.end.mockResolvedValue({ ok: true, data: {} });
});
afterEach(() => cleanup());

describe("useDayPlanSource", () => {
  it("skips the running-session lookup unless trackRunning is on", async () => {
    mount();
    await act(async () => {});
    expect(mocks.running).not.toHaveBeenCalled();
  });

  it("loads the running session when tracking is on", async () => {
    const { result } = mount(true);
    await waitFor(() => expect(result.current.running).toEqual(session));
    expect(mocks.running).toHaveBeenCalledWith({ workspaceId: "w1", sourceType: "ticket", sourceId: "t1" });
  });

  it("adds an item to the day plan after the notice is confirmed", async () => {
    const { result } = mount();
    await act(async () => result.current.addToDayPlan(true));
    expect(mocks.add).toHaveBeenCalledWith({ workspaceId: "w1", sourceType: "ticket", sourceId: "t1", hidden: true });
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.dayPlan.addedToast, expect.objectContaining({ action: expect.anything() }));
  });

  it("refuses the action when notice fails", async () => {
    mocks.notice.mockResolvedValueOnce({ ok: false, error: { message: "Nope" } });
    const { result } = mount();
    await act(async () => result.current.addToDayPlan());
    expect(mocks.add).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith("Nope");
  });

  it("asks the user to confirm the notice when it has not been seen", async () => {
    mocks.notice.mockResolvedValueOnce({ ok: true, data: { seen: false } });
    const { result } = mount();
    await act(async () => result.current.addToDayPlan());
    expect(mocks.requestNotice).toHaveBeenCalledTimes(1);
    expect(mocks.add).toHaveBeenCalledTimes(1);
  });

  it("skips the action when notice confirmation is declined", async () => {
    mocks.notice.mockResolvedValueOnce({ ok: true, data: { seen: false } });
    mocks.requestNotice.mockResolvedValueOnce(false);
    const { result } = mount();
    await act(async () => result.current.addToDayPlan());
    expect(mocks.add).not.toHaveBeenCalled();
  });

  it("starts a timer and ends it", async () => {
    const { result } = mount(true);
    await waitFor(() => expect(result.current.running).toEqual(session));
    await act(async () => result.current.start());
    expect(mocks.start).toHaveBeenCalledWith({ workspaceId: "w1", sourceType: "ticket", sourceId: "t1", hidden: false });
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.dayPlan.startedToast);
    await act(async () => result.current.end());
    expect(mocks.end).toHaveBeenCalledWith({ workspaceId: "w1", sessionId: "s1" });
    expect(result.current.running).toBeNull();
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.dayPlan.endedToast);
  });

  it("reports server failures from start, add and end", async () => {
    mocks.start.mockResolvedValueOnce({ ok: false, error: { message: "Start failed" } });
    mocks.add.mockResolvedValueOnce({ ok: false, error: { message: "Add failed" } });
    mocks.end.mockResolvedValueOnce({ ok: false, error: { message: "End failed" } });
    const { result } = mount(true);
    await waitFor(() => expect(result.current.running).toEqual(session));
    await act(async () => result.current.start());
    await act(async () => result.current.addToDayPlan());
    await act(async () => result.current.end());
    expect(mocks.toastError).toHaveBeenCalledWith("Start failed");
    expect(mocks.toastError).toHaveBeenCalledWith("Add failed");
    expect(mocks.toastError).toHaveBeenCalledWith("End failed");
  });

  it("toasts saveFailed when the notice check throws", async () => {
    mocks.notice.mockRejectedValueOnce(new Error("offline"));
    const { result } = mount();
    await act(async () => result.current.start());
    expect(mocks.toastError).toHaveBeenCalledWith(en.dayPlan.saveFailed);
  });
});
