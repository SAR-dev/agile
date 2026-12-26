// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMeetingActionItems } from "@/components/meetings/use-meeting-action-items";
import type { MeetingDetailView } from "@/lib/meetings/types";
import en from "@/messages/en.json";

const spies = vi.hoisted(() => ({
  add: vi.fn(),
  createTicket: vi.fn(),
  remove: vi.fn(),
  move: vi.fn(),
  reorder: vi.fn(),
  update: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  toastWarning: vi.fn(),
}));

vi.mock("@/app/actions/meetings", () => ({
  addActionItemAction: (input: unknown) => spies.add(input),
  createTicketFromActionItemAction: (input: unknown) => spies.createTicket(input),
  deleteActionItemAction: (input: unknown) => spies.remove(input),
  moveActionItemAction: (input: unknown) => spies.move(input),
  reorderActionItemAction: (input: unknown) => spies.reorder(input),
  updateActionItemAction: (input: unknown) => spies.update(input),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: spies.refresh }) }));
vi.mock("sonner", () => ({
  toast: { error: spies.toastError, success: spies.toastSuccess, warning: spies.toastWarning },
}));

const item = (id: string, label: string) => ({ id, label, assigneeId: null, dueDate: null });
const meeting = (overrides: Record<string, unknown> = {}) =>
  ({
    id: "m1",
    projectKey: "ENG",
    actionItems: [item("a1", "One"), item("a2", "Two"), item("a3", "Three")],
    ...overrides,
  }) as unknown as MeetingDetailView;

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {children}
  </NextIntlClientProvider>
);

const formEvent = { preventDefault: vi.fn() };
const mount = (m: MeetingDetailView = meeting()) => {
  const onMarker = vi.fn();
  const hook = renderHook(() => useMeetingActionItems({ workspaceId: "w1", meeting: m, onMarker }), { wrapper });
  return { ...hook, onMarker };
};

beforeEach(() => {
  for (const spy of Object.values(spies)) spy.mockReset();
  spies.add.mockResolvedValue({ ok: true, data: {} });
  spies.createTicket.mockResolvedValue({ ok: true, data: { assigneeDropped: false } });
  spies.remove.mockResolvedValue({ ok: true, data: {} });
  spies.move.mockResolvedValue({ ok: true, data: { updatedAt: "2026-12-26T00:00:00Z" } });
  spies.reorder.mockResolvedValue({ ok: true, data: { updatedAt: "2026-12-26T00:00:00Z" } });
  spies.update.mockResolvedValue({ ok: true, data: {} });
});

afterEach(() => cleanup());

describe("useMeetingActionItems", () => {
  it("adds a trimmed item and clears the draft, ignoring blank input", async () => {
    const { result } = mount();
    await act(async () => result.current.setNewItem("   "));
    await act(async () => result.current.addItem(formEvent as never));
    expect(spies.add).not.toHaveBeenCalled();

    await act(async () => result.current.setNewItem("  Follow up  "));
    await act(async () => result.current.addItem(formEvent as never));
    expect(spies.add).toHaveBeenCalledWith({ workspaceId: "w1", meetingId: "m1", label: "Follow up", assigneeId: null, dueDate: null });
    expect(result.current.newItem).toBe("");
    expect(spies.refresh).toHaveBeenCalledTimes(1);
  });

  it("toasts the server message when adding fails, and saveFailed when the call throws", async () => {
    spies.add.mockResolvedValueOnce({ ok: false, error: { message: "Nope" } });
    const { result } = mount();
    await act(async () => result.current.setNewItem("X"));
    await act(async () => result.current.addItem(formEvent as never));
    expect(spies.toastError).toHaveBeenCalledWith("Nope");

    spies.add.mockRejectedValueOnce(new Error("network"));
    await act(async () => result.current.addItem(formEvent as never));
    expect(spies.toastError).toHaveBeenCalledWith(en.meetings.saveFailed);
  });

  it("requires a project pick for untagged meetings, then creates the ticket", async () => {
    const { result } = mount(meeting({ projectKey: null }));
    expect(result.current.needsProject).toBe(true);
    await act(async () => result.current.createTicket("a1"));
    expect(spies.createTicket).not.toHaveBeenCalled();
    expect(spies.toastError).toHaveBeenCalledWith(en.meetings.projectRequired);

    await act(async () => result.current.setTicketProjectKey("OPS"));
    await act(async () => result.current.createTicket("a1"));
    expect(spies.createTicket).toHaveBeenCalledWith({ workspaceId: "w1", meetingId: "m1", actionItemId: "a1", projectKey: "OPS" });
    expect(spies.toastSuccess).toHaveBeenCalledWith(en.meetings.ticketCreated);
  });

  it("warns instead of celebrating when the assignee was dropped", async () => {
    spies.createTicket.mockResolvedValue({ ok: true, data: { assigneeDropped: true } });
    const { result } = mount();
    await act(async () => result.current.createTicket("a1"));
    expect(spies.createTicket).toHaveBeenCalledWith({ workspaceId: "w1", meetingId: "m1", actionItemId: "a1" });
    expect(spies.toastWarning).toHaveBeenCalledWith(en.meetings.assigneeDropped);
    expect(spies.toastSuccess).not.toHaveBeenCalled();
  });

  it("moves an item and marks the meeting; a conflict surfaces its message", async () => {
    const { result, onMarker } = mount();
    await act(async () => result.current.moveItem("a2", "up"));
    expect(spies.move).toHaveBeenCalledWith({ workspaceId: "w1", meetingId: "m1", actionItemId: "a2", direction: "up" });
    expect(onMarker).toHaveBeenCalledWith("2026-12-26T00:00:00Z");

    spies.move.mockResolvedValueOnce({ ok: false, error: { code: "conflict", message: "stale" } });
    await act(async () => result.current.moveItem("a2", "down"));
    expect(spies.toastError).toHaveBeenCalledWith(en.meetings.conflict, expect.objectContaining({ action: expect.anything() }));
  });

  it("reorders optimistically on drop and rolls back on failure", async () => {
    const gate: { open?: () => void } = {};
    const wait = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    spies.reorder.mockImplementationOnce(async () => {
      await wait;
      return { ok: true, data: { updatedAt: "2026-12-26T00:00:01Z" } };
    });
    const { result, onMarker } = mount();
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.endDrag({ active: { id: "a1" }, over: { id: "a3" } } as never);
    });
    expect(result.current.actionItems.map((i) => i.id)).toEqual(["a2", "a3", "a1"]);
    await act(async () => {
      gate.open?.();
      await pending;
    });
    expect(spies.reorder).toHaveBeenCalledWith({ workspaceId: "w1", meetingId: "m1", actionItemId: "a1", afterId: "a3" });
    expect(onMarker).toHaveBeenCalledWith("2026-12-26T00:00:01Z");

    // Dropping on itself (or nowhere) never calls the server.
    await act(async () => result.current.endDrag({ active: { id: "a1" }, over: { id: "a1" } } as never));
    await act(async () => result.current.endDrag({ active: { id: "a1" }, over: null } as never));
    expect(spies.reorder).toHaveBeenCalledTimes(1);
  });

  it("edits and deletes items through the server actions", async () => {
    const { result } = mount();
    act(() => result.current.startEdit("a2", "Two", "", ""));
    expect(result.current.editingId).toBe("a2");
    await act(async () => result.current.setEditLabel("  Two edited  "));
    await act(async () => result.current.saveItem(formEvent as never));
    expect(spies.update).toHaveBeenCalledWith({
      workspaceId: "w1",
      meetingId: "m1",
      actionItemId: "a2",
      label: "Two edited",
      assigneeId: null,
      dueDate: null,
    });
    expect(result.current.editingId).toBeNull();
    expect(spies.toastSuccess).toHaveBeenCalledWith(en.meetings.itemUpdated);

    await act(async () => result.current.removeItem("a2"));
    expect(spies.remove).toHaveBeenCalledWith({ workspaceId: "w1", meetingId: "m1", actionItemId: "a2" });
    expect(spies.toastSuccess).toHaveBeenCalledWith(en.meetings.itemDeleted);
    await waitFor(() => expect(result.current.itemBusyId).toBeNull());
  });
});
