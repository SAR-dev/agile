// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TicketDetail } from "@/lib/tickets/types";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({ useParams: () => ({ ws: "demo" }), useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/tickets", () => ({
  setTicketStatusAction: vi.fn(),
  setTicketWatcherAction: vi.fn(),
  updateTicketAction: vi.fn(),
}));
vi.mock("@/app/actions/projects", () => ({ createLabelAction: vi.fn() }));

// The pickers are covered elsewhere; here each one only has to show up, so a mount can be counted.
vi.mock("@/components/tickets/pickers/entity-pickers", () => ({
  AssigneePicker: () => <div data-testid="assignee-picker" />,
  ComponentPicker: () => <div data-testid="component-picker" />,
  ParentPicker: () => <div data-testid="parent-picker" />,
  ReleasePicker: () => <div data-testid="release-picker" />,
  SprintPicker: () => <div data-testid="sprint-picker" />,
}));
vi.mock("@/components/tickets/pickers/enum-pickers", () => ({
  EstimatePicker: () => <div data-testid="estimate-picker" />,
  PriorityPicker: () => <div data-testid="priority-picker" />,
  StatusPicker: () => <div data-testid="status-picker" />,
  TypePicker: () => <div data-testid="type-picker" />,
}));
vi.mock("@/components/tickets/pickers/labels-picker", () => ({ LabelsPicker: () => <div data-testid="labels-picker" /> }));
vi.mock("@/components/tickets/pickers/due-date-picker", () => ({ DueDatePicker: () => <div data-testid="due-date-picker" /> }));
vi.mock("@/components/tickets/pickers/start-date-picker", () => ({ StartDatePicker: () => <div data-testid="start-date-picker" /> }));
vi.mock("@/components/tickets/custom-field-input", () => ({ CustomFieldInput: () => <div data-testid="custom-field" /> }));
vi.mock("@/components/tickets/watcher-list", () => ({ WatcherList: () => <div data-testid="watcher-list" /> }));

import { TicketFieldsClient } from "@/components/tickets/ticket-fields";

afterEach(() => cleanup());

const ticket = {
  id: "i-1",
  projectKey: "ENG",
  number: 7,
  type: "task",
  status: "todo",
  priority: "medium",
  assignee: null,
  reporter: { id: "u-1", name: "Rafi" },
  points: null,
  labels: [],
  sprintId: null,
  releaseId: null,
  componentId: null,
  parentKey: null,
  startDate: null,
  dueDate: null,
  customFields: {},
  watchers: [],
  linked: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-02T00:00:00.000Z",
  resolvedAt: null,
} as unknown as TicketDetail;

function renderFields() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TicketFieldsClient workspaceId="ws-1" ticket={ticket} people={[]} sprints={[]} labels={[]} parents={[]} canOverrideBlocked={false}>
        <p>main column</p>
      </TicketFieldsClient>
    </NextIntlClientProvider>,
  );
}

describe("TicketFieldsClient", () => {
  it("mounts each field once, not once per breakpoint", () => {
    const { container, getAllByTestId } = renderFields();
    expect(container.querySelectorAll('[data-slot="ticket-fields-layout"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-slot="ticket-fields-primary"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-slot="ticket-fields"]')).toHaveLength(1);
    expect(container.querySelector('[data-slot="ticket-fields-compact"]')).toBeNull();
    for (const id of ["status-picker", "assignee-picker", "priority-picker", "type-picker", "sprint-picker", "labels-picker"]) {
      expect(getAllByTestId(id)).toHaveLength(1);
    }
  });

  it("puts the main column between the primary fields and the rest, so tab order matches what is on screen", () => {
    const { container, getByText } = renderFields();
    const primary = container.querySelector('[data-slot="ticket-fields-primary"]') as HTMLElement;
    const main = getByText("main column");
    const rest = container.querySelector('[data-slot="ticket-fields"]') as HTMLElement;
    expect(primary.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main.compareDocumentPosition(rest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps status, assignee and priority in the primary group and everything else in the rest", () => {
    const { container } = renderFields();
    const primary = container.querySelector('[data-slot="ticket-fields-primary"]') as HTMLElement;
    const rest = container.querySelector('[data-slot="ticket-fields"]') as HTMLElement;
    for (const id of ["status-picker", "assignee-picker", "priority-picker"]) {
      expect(primary.querySelector(`[data-testid="${id}"]`)).not.toBeNull();
      expect(rest.querySelector(`[data-testid="${id}"]`)).toBeNull();
    }
    expect(rest.querySelector('[data-testid="sprint-picker"]')).not.toBeNull();
  });
});
