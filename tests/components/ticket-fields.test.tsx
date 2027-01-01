// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TicketFieldsClient } from "@/components/tickets/ticket-fields";
import type { TicketDetail } from "@/lib/tickets/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ update: vi.fn(), setStatus: vi.fn(), createLabel: vi.fn(), refresh: vi.fn(), toastError: vi.fn() }));

vi.mock("@/app/actions/tickets", () => ({
  updateTicketAction: (input: unknown) => mocks.update(input),
  setTicketStatusAction: (input: unknown) => mocks.setStatus(input),
}));
vi.mock("@/app/actions/projects", () => ({ createLabelAction: (input: unknown) => mocks.createLabel(input) }));
vi.mock("@/components/tickets/ticket-refresh", () => ({ useTicketRefresh: () => mocks.refresh }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, success: vi.fn() } }));

const ticket = (overrides: Record<string, unknown> = {}): TicketDetail =>
  ({
    id: "t1",
    projectKey: "ENG",
    number: 1,
    title: "Field updates",
    status: "todo",
    statusName: "Todo",
    category: "todo",
    type: "task",
    typeName: "Task",
    typeColor: "#2563eb",
    priority: "medium",
    points: 3,
    assignee: null,
    reporter: { id: "u1", name: "Ana" },
    labels: [],
    parentKey: null,
    sprintId: null,
    releaseId: null,
    componentId: null,
    dueDate: null,
    startDate: null,
    resolvedAt: null,
    customFields: [],
    linked: [],
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-02T00:00:00Z",
    ...overrides,
  }) as unknown as TicketDetail;

const ui = (props: Partial<React.ComponentProps<typeof TicketFieldsClient>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, enums: en.enums, common: en.common, errors: en.errors }}>
      <TicketFieldsClient
        workspaceId="w1"
        ticket={ticket()}
        people={[{ id: "u1", name: "Ana" } as never]}
        statuses={[
          { key: "todo", name: "Todo", category: "todo" },
          { key: "in_progress", name: "In progress", category: "doing" },
        ]}
        types={[{ key: "task", name: "Task", color: "#2563eb" }]}
        sprints={[]}
        labels={[{ id: "l1", name: "bug", color: "red" } as never]}
        parents={[]}
        canOverrideBlocked={false}
        {...props}
      >
        <div>Main column</div>
      </TicketFieldsClient>
    </NextIntlClientProvider>,
  );

const openPicker = (label: string) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${label}`) }));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.update.mockResolvedValue({ ok: true, data: ticket() });
  mocks.setStatus.mockResolvedValue({ ok: true, data: ticket({ status: "in_progress" }) });
  mocks.createLabel.mockResolvedValue({ ok: true, data: { id: "l2", name: "new" } });
});

afterEach(() => cleanup());

describe("TicketFieldsClient", () => {
  it("renders the current field values and the main column", () => {
    ui();
    expect(screen.getByText("Main column")).toBeTruthy();
    expect(screen.getByRole("button", { name: new RegExp(en.tickets.status) })).toBeTruthy();
    expect(screen.getByRole("button", { name: new RegExp(en.tickets.priority) })).toBeTruthy();
  });

  it("changes status through the picker and refreshes", async () => {
    ui();
    openPicker(`${en.tickets.status}:`);
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /In progress/ }));
    await waitFor(() => expect(mocks.setStatus).toHaveBeenCalledTimes(1));
    expect(mocks.setStatus).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: "w1", key: "ENG-1", status: "in_progress" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it("rolls back and toasts when a status change fails", async () => {
    mocks.setStatus.mockResolvedValueOnce({ ok: false, error: { message: "Locked" } });
    ui();
    openPicker(`${en.tickets.status}:`);
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /In progress/ }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Locked"));
    expect(screen.getAllByText("Todo").length).toBeGreaterThan(0);
  });

  it("offers only the moves the transition rules allow", async () => {
    ui({ transitions: [{ typeKey: "task", fromKey: "in_progress", toKey: "todo" }] });
    openPicker(`${en.tickets.status}:`);
    expect(await screen.findByRole("menuitemradio", { name: /Todo/ })).toBeTruthy();
    expect(screen.queryByRole("menuitemradio", { name: /In progress/ })).toBeNull();
  });

  it("asks for missing required fields, then saves them with the move", async () => {
    mocks.setStatus.mockResolvedValueOnce({
      ok: false,
      error: { message: "needs", fields: { status: "transition_requires_fields", dueDate: "required" } },
    });
    ui();
    openPicker(`${en.tickets.status}:`);
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /In progress/ }));
    fireEvent.change(await screen.findByLabelText(en.tickets.transitionField.dueDate, { selector: "#required-dueDate" }), {
      target: { value: "2027-02-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.requiredSubmit }));
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ status: "in_progress", dueDate: "2027-02-01" })),
    );
  });

  it("changes priority through the picker", async () => {
    ui();
    openPicker(`${en.tickets.priority}:`);
    fireEvent.click(
      (await screen.findAllByRole("menuitemradio")).find((item) => item.textContent === en.enums.priority.high) as HTMLElement,
    );
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ workspaceId: "w1", key: "ENG-1", priority: "high" })),
    );
  });

  it("changes the estimate through the picker", async () => {
    ui();
    openPicker("Estimate \\(points\\):");
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /5 points/ }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ estimate: 5 })));
  });

  it("reports a failed priority change", async () => {
    mocks.update.mockResolvedValueOnce({ ok: false, error: { message: "Nope" } });
    ui();
    openPicker(`${en.tickets.priority}:`);
    fireEvent.click(
      (await screen.findAllByRole("menuitemradio")).find((item) => item.textContent === en.enums.priority.low) as HTMLElement,
    );
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Nope"));
  });
});
