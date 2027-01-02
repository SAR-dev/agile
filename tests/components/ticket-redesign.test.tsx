// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TicketDetail } from "@/lib/tickets/types";
import en from "@/messages/en.json";

const actions = vi.hoisted(() => ({
  setTicketStatusAction: vi.fn(),
  setTicketWatcherAction: vi.fn(),
  toggleWatcherAction: vi.fn(),
  updateTicketAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ ws: "demo" }), useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/tickets", () => actions);
vi.mock("@/app/actions/projects", () => ({ createLabelAction: vi.fn() }));
vi.mock("@/components/tickets/pickers/entity-pickers", () => ({
  AssigneePicker: () => null,
  ComponentPicker: () => <div data-testid="component-picker" />,
  ParentPicker: () => null,
  ReleasePicker: () => null,
  SprintPicker: () => null,
}));
vi.mock("@/components/tickets/pickers/enum-pickers", () => ({
  EstimatePicker: () => null,
  PriorityPicker: () => null,
  StatusPicker: () => null,
  TypePicker: () => null,
}));
vi.mock("@/components/tickets/pickers/labels-picker", () => ({ LabelsPicker: () => null }));
vi.mock("@/components/tickets/pickers/due-date-picker", () => ({ DueDatePicker: () => <div data-testid="due-date-picker" /> }));
vi.mock("@/components/tickets/pickers/start-date-picker", () => ({ StartDatePicker: () => <div data-testid="start-date-picker" /> }));
// Stands in for the searchable list: one button that adds or removes a second person.
vi.mock("@/components/tickets/watcher-list", () => ({
  WatcherList: ({ watchers, onToggle }: { watchers: { id: string }[]; onToggle: (id: string, next: boolean) => void }) => (
    <button type="button" onClick={() => onToggle("u-2", !watchers.some((w) => w.id === "u-2"))}>
      toggle other
    </button>
  ),
}));

import { CollapsibleSection, CollapsibleSectionGroup } from "@/components/disclosure/collapsible-section";
import { TicketFieldsClient } from "@/components/tickets/ticket-fields";
import { TicketWatchControl } from "@/components/tickets/ticket-watch-control";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const wrap = (node: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={en}>
      {node}
    </NextIntlClientProvider>,
  );

const ticket = {
  projectKey: "ENG",
  number: 7,
  status: "todo",
  priority: "medium",
  assignee: null,
  reporter: { id: "u-1", name: "Rafi" },
  labels: [],
  customFields: {},
  linked: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
} as unknown as TicketDetail;

const fields = (panel: boolean) =>
  wrap(
    <TicketFieldsClient
      workspaceId="ws-1"
      ticket={ticket}
      people={[]}
      sprints={[]}
      labels={[]}
      parents={[]}
      canOverrideBlocked={false}
      panel={panel}
    >
      <p>main</p>
    </TicketFieldsClient>,
  );

describe("ticket fields", () => {
  it("panel: reveals reporter, component and dates on request", () => {
    fields(true);
    expect(screen.queryByTestId("component-picker")).toBeNull();
    expect(screen.queryByText("Rafi")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.showAllFields }));
    for (const id of ["component-picker", "start-date-picker", "due-date-picker"]) expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.getByText("Rafi")).toBeTruthy();
  });

  it("details page: hides empty dates and component until asked", () => {
    fields(false);
    expect(screen.queryByTestId("due-date-picker")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show empty fields (3)" }));
    for (const id of ["component-picker", "start-date-picker", "due-date-picker"]) expect(screen.getByTestId(id)).toBeTruthy();
  });
});

describe("compact sections", () => {
  it("shows an empty section as a button that opens the add form", () => {
    wrap(
      <CollapsibleSectionGroup compact>
        <CollapsibleSection title="Checklist" addLabel="Add item">
          {(_open, adding) => (adding ? <input aria-label="New item" /> : null)}
        </CollapsibleSection>
      </CollapsibleSectionGroup>,
    );
    expect(screen.queryByRole("button", { name: "Checklist" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    expect(screen.getByLabelText("New item")).toBeTruthy();
  });
});

describe("TicketWatchControl", () => {
  const control = () =>
    wrap(
      <TicketWatchControl
        workspaceId="ws-1"
        ticketKey="ENG-7"
        initialWatching={false}
        initialWatchers={[]}
        people={[{ id: "u-2", name: "Mina" }]}
        viewerId="u-1"
      />,
    );
  const open = () => fireEvent.click(screen.getByRole("button", { name: "Watchers: 0" }));
  const click = async (name: string | RegExp) => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name }));
    });
  };

  it("toggles your own watch", async () => {
    actions.toggleWatcherAction.mockResolvedValue({ ok: true, data: {} });
    control();
    open();
    await click(/^Watch \d/);
    expect(actions.toggleWatcherAction).toHaveBeenCalledWith({ workspaceId: "ws-1", key: "ENG-7" });
    expect(screen.getByRole("button", { name: /^Watching / }).getAttribute("aria-pressed")).toBe("true");
  });

  it("adds and removes another person", async () => {
    actions.setTicketWatcherAction.mockImplementation(async ({ watching }) => ({
      ok: true,
      data: { watchers: watching ? [{ id: "u-2", name: "Mina" }] : [] },
    }));
    control();
    open();
    await click("toggle other");
    expect(screen.getByRole("button", { name: "Watchers: 1" })).toBeTruthy();
    await click("toggle other");
    expect(screen.getByRole("button", { name: "Watchers: 0" })).toBeTruthy();
  });

  it("rolls back when the save fails", async () => {
    actions.setTicketWatcherAction.mockResolvedValue({ ok: false, error: { message: "nope" } });
    control();
    open();
    await click("toggle other");
    expect(screen.getByRole("button", { name: "Watchers: 0" })).toBeTruthy();
  });
});
