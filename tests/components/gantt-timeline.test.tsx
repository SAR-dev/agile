// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GanttTimeline } from "@/components/projects/gantt/gantt-timeline";
import type { RoadmapTicket } from "@/lib/roadmap/read-model";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  createTicket: vi.fn(),
  reschedule: vi.fn(),
  createLink: vi.fn(),
  removeLink: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }) }));
vi.mock("@/app/actions/tickets", () => ({
  createTicketAction: (input: unknown) => mocks.createTicket(input),
  rescheduleTicketAction: (input: unknown) => mocks.reschedule(input),
  createTicketLinkAction: (input: unknown) => mocks.createLink(input),
  removeTicketLinkAction: (input: unknown) => mocks.removeLink(input),
  getTicketViewAction: vi.fn(async () => ({ ok: false, error: { message: "Not found" } })),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock("@/components/projects/gantt/roadmap-toolbar", () => ({
  RoadmapToolbar: ({ filters, onChange }: { filters: Record<string, unknown>; onChange: (next: Record<string, unknown>) => void }) => (
    <div>
      <span data-testid="filters">{JSON.stringify(filters)}</span>
      <button type="button" onClick={() => onChange({ ...filters, q: "api" })}>
        stub-filter
      </button>
    </div>
  ),
}));

const ticket = (id: string, overrides: Partial<RoadmapTicket> = {}): RoadmapTicket => ({
  id,
  key: `ENG-${id.slice(1)}`,
  title: `Ticket ${id}`,
  category: "todo",
  typeParentRule: "none",
  parentId: null,
  startDate: "2026-01-02",
  dueDate: "2026-01-06",
  releaseId: null,
  updatedAt: "2026-01-01T00:00:00Z",
  status: "todo",
  statusName: "Todo",
  typeKey: "task",
  typeName: "Task",
  typeColor: "#2563eb",
  assignee: null,
  ...overrides,
});

const ui = (props: Partial<React.ComponentProps<typeof GanttTimeline>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <GanttTimeline
        workspaceId="w1"
        workspaceSlug="demo"
        projectKey="ENG"
        canEdit
        canCreate
        todayIso="2026-01-03"
        tickets={[ticket("t1")]}
        statuses={[{ key: "todo", name: "Todo" }]}
        types={[{ key: "task", name: "Task" } as never]}
        initialFilters={{ q: "", epic: [], type: [], status: [], assignee: [] }}
        initialSelectedKey={null}
        releases={[]}
        sprints={[]}
        links={[]}
        {...props}
      />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/w/demo/p/ENG/roadmap");
  mocks.createTicket.mockResolvedValue({ ok: true, data: { key: "ENG-2" } });
  mocks.reschedule.mockResolvedValue({ ok: true, data: {} });
  mocks.createLink.mockResolvedValue({ ok: true, data: {} });
  mocks.removeLink.mockResolvedValue({ ok: true, data: {} });
});

afterEach(() => cleanup());

describe("GanttTimeline", () => {
  it("shows the empty state when there is nothing to draw and creating is disabled", () => {
    ui({ tickets: [], canCreate: false });
    expect(screen.getByText(en.roadmap.ganttEmpty)).toBeTruthy();
  });

  it("renders dated ticket bars", () => {
    ui();
    expect(screen.getAllByText("Ticket t1").length).toBeGreaterThan(0);
    expect(screen.getByText("ENG-1")).toBeTruthy();
  });

  it("updates the URL when filters change", () => {
    ui();
    fireEvent.click(screen.getByRole("button", { name: "stub-filter" }));
    expect(JSON.parse(screen.getByTestId("filters").textContent ?? "{}")).toMatchObject({ q: "api" });
    expect(window.location.search).toContain("q=api");
  });

  it("opens the ticket when Enter is pressed on its bar", () => {
    ui();
    const bar = document.querySelector("[data-gantt-bar]") as HTMLElement | null;
    if (!bar) throw new Error("no gantt bar");
    fireEvent.keyDown(bar, { key: "Enter" });
    expect(window.location.search).toContain("selected=ENG-1");
  });

  it("requests a reschedule from an arrow key and confirms it", async () => {
    ui();
    const bar = document.querySelector("[data-gantt-bar]") as HTMLElement | null;
    if (!bar) throw new Error("no gantt bar");
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    const confirm = await screen.findByRole("button", { name: en.roadmap.ganttConfirmReschedule });
    fireEvent.click(confirm);
    await waitFor(() => expect(mocks.reschedule).toHaveBeenCalledTimes(1));
    expect(mocks.reschedule).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: "w1", key: "ENG-1" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.roadmap.ganttUpdated);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("cancels a pending reschedule", async () => {
    ui();
    const bar = document.querySelector("[data-gantt-bar]") as HTMLElement | null;
    if (!bar) throw new Error("no gantt bar");
    fireEvent.keyDown(bar, { key: "ArrowLeft" });
    await screen.findByRole("button", { name: en.roadmap.ganttCancel });
    fireEvent.click(screen.getByRole("button", { name: en.roadmap.ganttCancel }));
    expect(mocks.reschedule).not.toHaveBeenCalled();
  });

  it("creates a ticket inline from the composer and toasts a failure", async () => {
    ui({ types: [{ key: "task", name: "Task", parentRule: "none" } as never] });
    fireEvent.click(screen.getByRole("button", { name: en.roadmap.addEpic }));
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "New epic" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(mocks.createTicket).toHaveBeenCalledWith(expect.objectContaining({ title: "New epic", parentId: null })));
    expect(mocks.toastSuccess).toHaveBeenCalled();

    mocks.createTicket.mockResolvedValueOnce({ ok: false, error: { message: "denied" } });
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Another" } });
    fireEvent.keyDown(screen.getByRole("textbox"), { key: "Enter" });
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("denied"));
  });

  it("reports a failed reschedule", async () => {
    mocks.reschedule.mockResolvedValueOnce({ ok: false, error: { message: "Stale" } });
    ui();
    const bar = document.querySelector("[data-gantt-bar]") as HTMLElement | null;
    if (!bar) throw new Error("no gantt bar");
    fireEvent.keyDown(bar, { key: "ArrowRight" });
    fireEvent.click(await screen.findByRole("button", { name: en.roadmap.ganttConfirmReschedule }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Stale"));
  });
});
