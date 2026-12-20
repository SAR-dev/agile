// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IssueDetail } from "@/lib/issues/types";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/app/actions/issues", () => ({
  setIssueStatusAction: vi.fn(),
  setIssueWatcherAction: vi.fn(),
  updateIssueAction: vi.fn(),
}));
vi.mock("@/app/actions/projects", () => ({ createLabelAction: vi.fn() }));

// The pickers are covered elsewhere; here each one only has to show up, so a mount can be counted.
const stub = (id: string) => () => <div data-testid={id} />;
vi.mock("@/components/issues/pickers/entity-pickers", () => ({
  AssigneePicker: stub("assignee-picker"),
  ComponentPicker: stub("component-picker"),
  ParentPicker: stub("parent-picker"),
  ReleasePicker: stub("release-picker"),
  SprintPicker: stub("sprint-picker"),
}));
vi.mock("@/components/issues/pickers/enum-pickers", () => ({
  EstimatePicker: stub("estimate-picker"),
  PriorityPicker: stub("priority-picker"),
  StatusPicker: stub("status-picker"),
  TypePicker: stub("type-picker"),
}));
vi.mock("@/components/issues/pickers/labels-picker", () => ({ LabelsPicker: stub("labels-picker") }));
vi.mock("@/components/issues/pickers/due-date-picker", () => ({ DueDatePicker: stub("due-date-picker") }));
vi.mock("@/components/issues/pickers/start-date-picker", () => ({ StartDatePicker: stub("start-date-picker") }));
vi.mock("@/components/issues/custom-field-input", () => ({ CustomFieldInput: stub("custom-field") }));
vi.mock("@/components/issues/watcher-list", () => ({ WatcherList: stub("watcher-list") }));

import { IssueFieldsClient } from "@/components/issues/issue-fields";

afterEach(() => cleanup());

const issue = {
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
} as unknown as IssueDetail;

function renderFields() {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <IssueFieldsClient workspaceId="ws-1" issue={issue} people={[]} sprints={[]} labels={[]} parents={[]} canOverrideBlocked={false}>
        <p>main column</p>
      </IssueFieldsClient>
    </NextIntlClientProvider>,
  );
}

describe("IssueFieldsClient", () => {
  it("mounts each field once, not once per breakpoint", () => {
    const { container, getAllByTestId } = renderFields();
    expect(container.querySelectorAll('[data-slot="issue-fields-layout"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-slot="issue-fields-primary"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-slot="issue-fields"]')).toHaveLength(1);
    expect(container.querySelector('[data-slot="issue-fields-compact"]')).toBeNull();
    for (const id of ["status-picker", "assignee-picker", "priority-picker", "type-picker", "sprint-picker", "labels-picker"]) {
      expect(getAllByTestId(id)).toHaveLength(1);
    }
  });

  it("puts the main column between the primary fields and the rest, so tab order matches what is on screen", () => {
    const { container, getByText } = renderFields();
    const primary = container.querySelector('[data-slot="issue-fields-primary"]') as HTMLElement;
    const main = getByText("main column");
    const rest = container.querySelector('[data-slot="issue-fields"]') as HTMLElement;
    expect(primary.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main.compareDocumentPosition(rest) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps status, assignee and priority in the primary group and everything else in the rest", () => {
    const { container } = renderFields();
    const primary = container.querySelector('[data-slot="issue-fields-primary"]') as HTMLElement;
    const rest = container.querySelector('[data-slot="issue-fields"]') as HTMLElement;
    for (const id of ["status-picker", "assignee-picker", "priority-picker"]) {
      expect(primary.querySelector(`[data-testid="${id}"]`)).not.toBeNull();
      expect(rest.querySelector(`[data-testid="${id}"]`)).toBeNull();
    }
    expect(rest.querySelector('[data-testid="sprint-picker"]')).not.toBeNull();
  });
});
