// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GanttTimeline } from "@/components/projects/gantt/gantt-timeline";
import en from "@/messages/en.json";

const actions = vi.hoisted(() => ({
  create: vi.fn(async (_input: unknown) => ({ ok: true, data: {} })),
  remove: vi.fn(async (_input: unknown) => ({ ok: true, data: {} })),
}));
vi.mock("@/app/actions/tickets", () => ({
  createTicketAction: vi.fn(),
  rescheduleTicketAction: vi.fn(),
  createTicketLinkAction: actions.create,
  removeTicketLinkAction: actions.remove,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/tickets/ticket-sheet", () => ({ TicketSheet: () => null }));
vi.mock("@/components/tickets/use-selected-ticket", () => ({
  useSelectedTicket: () => ({ selected: null, openTicket: vi.fn(), closeTicket: vi.fn() }),
}));

const STORAGE_KEY = "roadmap:view:ws:ENG";

beforeAll(() => {
  // jsdom has no pointer capture or hit testing.
  HTMLElement.prototype.setPointerCapture = () => undefined;
});
beforeEach(() => {
  window.localStorage.clear();
  actions.create.mockClear();
  actions.remove.mockClear();
});
afterEach(cleanup);

const work = (id: string, startDate: string, dueDate: string, parentId: string | null = null) => ({
  id,
  key: `ENG-${id}`,
  title: `Work ${id}`,
  category: "todo",
  typeParentRule: id === "1" ? "none" : "epic_child",
  parentId,
  startDate,
  dueDate,
  releaseId: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  status: "todo",
  statusName: "To do",
  typeKey: "story",
  typeName: "Story",
  typeColor: "story",
  assignee: null,
});

function show({ canEdit = true } = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <GanttTimeline
        workspaceId="ws"
        workspaceSlug="acme"
        projectKey="ENG"
        canEdit={canEdit}
        canCreate={false}
        todayIso="2026-01-12"
        tickets={[
          work("1", "2026-01-01", "2026-01-20"),
          work("2", "2026-01-05", "2026-01-09", "1"),
          work("3", "2026-01-07", "2026-01-25", "1"),
        ]}
        statuses={[]}
        types={[]}
        initialFilters={{ q: "", epic: [], type: [], status: [], assignee: [] }}
        initialSelectedKey={null}
        releases={[]}
        sprints={[]}
        links={[{ sourceId: "2", targetId: "3" }]}
      />
    </NextIntlClientProvider>,
  );
}

const arrowName = "ENG-2 blocks ENG-3, but ENG-3 starts before ENG-2 ends";
const bar = (container: HTMLElement, id: string) => container.querySelector(`[data-gantt-bar="${id}"]`) as HTMLElement;
const handle = (key: string) => screen.getByRole("button", { name: `Draw a dependency from ${key}`, hidden: true });

describe("roadmap dependencies", () => {
  it("lists broken dependencies and work outside its epic in words", () => {
    show();
    expect(screen.getByText("Scheduling warnings (2)")).toBeTruthy();
    expect(screen.getAllByText("ENG-3 is scheduled outside the dates of epic ENG-1").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: arrowName, pressed: false })).toBeTruthy();
  });

  it("creates a blocks link by dragging the handle onto another bar", async () => {
    const { container } = show();
    document.elementsFromPoint = () => [bar(container, "1")];
    fireEvent.pointerDown(handle("ENG-3"), { button: 0 });
    fireEvent.pointerMove(handle("ENG-3"), { clientX: 40, clientY: 10 });
    expect(container.querySelector("[data-roadmap-draft]")).toBeTruthy();
    fireEvent.pointerUp(handle("ENG-3"), { clientX: 40, clientY: 10 });
    await waitFor(() =>
      expect(actions.create).toHaveBeenCalledWith({ workspaceId: "ws", key: "ENG-3", targetKey: "ENG-1", relation: "blocks" }),
    );
    expect(container.querySelector("[data-roadmap-draft]")).toBeNull();
  });

  it("creates nothing when dropped on its own bar, on empty space or after Escape", () => {
    const { container } = show();
    for (const hit of [[bar(container, "3")], []]) {
      document.elementsFromPoint = () => hit;
      fireEvent.pointerDown(handle("ENG-3"), { button: 0 });
      fireEvent.pointerUp(handle("ENG-3"));
    }
    document.elementsFromPoint = () => [bar(container, "1")];
    fireEvent.pointerDown(handle("ENG-3"), { button: 0 });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.pointerUp(handle("ENG-3"));
    expect(actions.create).not.toHaveBeenCalled();
  });

  it("removes a dependency from the keyboard", async () => {
    show();
    fireEvent.keyDown(screen.getByRole("button", { name: arrowName, pressed: false }), { key: "Enter" });
    const remove = screen.getByRole("button", { name: "Remove dependency" });
    expect(document.activeElement).toBe(remove);
    fireEvent.click(remove);
    await waitFor(() =>
      expect(actions.remove).toHaveBeenCalledWith({ workspaceId: "ws", key: "ENG-2", targetId: "3", relation: "blocks" }),
    );
  });

  it("gives viewers no handles and no remove button", () => {
    show({ canEdit: false });
    expect(screen.queryByRole("button", { name: /Draw a dependency/, hidden: true })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: arrowName, pressed: false }));
    expect(screen.queryByRole("button", { name: "Remove dependency" })).toBeNull();
  });
});

describe("roadmap saved view", () => {
  it("remembers zoom and collapsed rows", () => {
    const first = show();
    fireEvent.click(screen.getByRole("button", { name: "Week" }));
    fireEvent.click(screen.getByRole("button", { name: "Show or hide child tickets of ENG-1" }));
    first.unmount();
    show();
    expect(screen.getByRole("button", { name: "Week" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Show or hide child tickets of ENG-1" }).getAttribute("aria-expanded")).toBe("false");
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}")).toEqual({ zoom: "week", collapsed: ["1"] });
  });
});
