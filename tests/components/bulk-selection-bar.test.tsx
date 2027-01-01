// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { bulkUpdate, refresh, toastError } = vi.hoisted(() => ({
  bulkUpdate: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/app/actions/tickets", () => ({ bulkUpdateTicketsAction: bulkUpdate }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));
// A native select stands in for the Radix one, which jsdom cannot drive.
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (value: string) => void; children: React.ReactNode }) => (
    <select value={value} onChange={(event) => onValueChange(event.target.value)}>
      {children}
    </select>
  ),
  SelectContent: ({ children }: { children: React.ReactNode }) => children,
  SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
  SelectTrigger: () => null,
  SelectValue: () => null,
}));

import { BulkSelectionBar } from "@/components/tickets/bulk-selection-bar";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});

const selected = [
  { id: "t-1", projectKey: "ENG", number: 1 },
  { id: "t-2", projectKey: "ENG", number: 2 },
];
const people = [
  { id: "u-ada", name: "Ada Lovelace" },
  { id: "u-mo", name: "Mo" },
];
const statuses = [
  { key: "todo", name: "To do" },
  { key: "in_progress", name: "In progress" },
  { key: "done", name: "Done" },
];
const sprints = [
  { id: "s-1", name: "Sprint 1", state: "active" },
  { id: "s-2", name: "Sprint 2", state: "completed" },
];
const releases = [{ id: "r-1", name: "v1.0" }];
const components = [{ id: "c-1", name: "API" }];
const labels = [
  { id: "l-1", name: "bug" },
  { id: "l-2", name: "urgent" },
];
const fields = [
  { id: "cf-1", label: "Story points", kind: "number" },
  { id: "cf-2", label: "Approved", kind: "checkbox" },
];

function renderBar(props: Partial<React.ComponentProps<typeof BulkSelectionBar>> = {}, locale: "en" | "ja" = "en") {
  const messages = locale === "ja" ? ja : en;
  const onClear = vi.fn();
  const result = render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <BulkSelectionBar
        workspaceId="ws-1"
        projectKey="ENG"
        selected={selected}
        people={people}
        statuses={statuses}
        sprints={sprints}
        releases={releases}
        components={components}
        labels={labels}
        fields={fields}
        onClear={onClear}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return { onClear, messages, rerender: result.rerender };
}

const button = (name: string) => screen.getByRole("button", { name });
const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};
const allSucceeded = {
  ok: true as const,
  data: [
    { key: "ENG-1", status: "success" as const, message: "applied" },
    { key: "ENG-2", status: "success" as const, message: "applied" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  bulkUpdate.mockResolvedValue(allSucceeded);
});

afterEach(() => cleanup());

describe("bulk selection toolbar", () => {
  it("offers only statuses every selected ticket can move to", () => {
    renderBar({
      selected: [
        { id: "t-1", projectKey: "ENG", number: 1, type: "bug", status: "todo" },
        { id: "t-2", projectKey: "ENG", number: 2, type: "task", status: "todo" },
      ],
      transitions: [{ typeKey: "bug", fromKey: "todo", toKey: "done" }],
    });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.status }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Done" })).toBeTruthy();
    expect(dialog.queryByRole("button", { name: "In progress" })).toBeNull();
  });

  it("appears only while tickets are selected and offers the wired actions without destructive delete", () => {
    const { rerender } = renderBar({ selected: [] });
    expect(screen.queryByRole("toolbar")).toBeNull();

    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <BulkSelectionBar
          workspaceId="ws-1"
          projectKey="ENG"
          selected={selected}
          people={people}
          statuses={statuses}
          sprints={sprints}
          releases={releases}
          components={components}
          labels={labels}
          fields={fields}
          onClear={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("toolbar", { name: "2 tickets selected" })).toBeTruthy();
    expect(screen.getByText("2 selected")).toBeTruthy();
    for (const name of [
      "Assign",
      "Status",
      "Priority",
      "Move",
      "Release",
      "Component",
      "Labels",
      "Due date",
      "Custom field",
      "Clear selection",
    ]) {
      expect(button(name)).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(screen.queryByRole("button", { name: /archive/i })).toBeNull();
  });

  it("does not offer a custom field action when no custom fields exist", () => {
    renderBar({ fields: [] });
    expect(screen.queryByRole("button", { name: "Custom field" })).toBeNull();
    expect(button("Status")).toBeTruthy();
  });

  it("clears the selection when the user dismisses the toolbar", async () => {
    const { onClear } = renderBar();
    await click(button("Clear selection"));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("falls back to default statuses when no project statuses are supplied and reports the applied count", async () => {
    const { onClear } = renderBar({ statuses: [] });
    await click(button("Status"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Change status")).toBeTruthy();
    expect(screen.getByText("Applies to 2 selected tickets.")).toBeTruthy();
    expect(button("To do")).toBeTruthy();
    expect(button("In progress")).toBeTruthy();
    expect(button("Done")).toBeTruthy();

    await click(button("In progress"));
    expect(bulkUpdate).toHaveBeenCalledWith({
      workspaceId: "ws-1",
      projectKey: "ENG",
      keys: ["ENG-1", "ENG-2"],
      change: { status: "in_progress" },
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("2 succeeded · 0 failed");
    expect(screen.getByText("ENG-1")).toBeTruthy();
    expect(screen.getByText("ENG-2")).toBeTruthy();
    expect(screen.getAllByText("Applied").length).toBe(2);
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("sends the canonical status key for custom project statuses", async () => {
    renderBar({ statuses: [{ key: "review", name: "In review" }] });
    await click(button("Status"));
    expect(screen.queryByRole("button", { name: "To do" })).toBeNull();
    await click(await screen.findByRole("button", { name: "In review" }));
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { status: "review" } }));
  });

  it("changes priority from translated labels in both English and Japanese", async () => {
    const { messages } = renderBar({}, "ja");
    await click(button(messages.tickets.priority));
    expect(await screen.findByText("選択した2件のチケットに適用されます。")).toBeTruthy();
    expect(button("最高")).toBeTruthy();
    expect(button("最低")).toBeTruthy();
    await click(button("高"));
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { priority: "high" } }));
  });

  it("filters people by name and can set or clear the assignee", async () => {
    renderBar();
    await click(button("Assign"));
    const search = await screen.findByRole("textbox", { name: "Search people" });
    fireEvent.change(search, { target: { value: "  ADA  " } });
    expect(button("Ada Lovelace")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mo" })).toBeNull();

    await click(button("Unassigned"));
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { assigneeId: null } }));
    expect(screen.queryByRole("dialog")).toBeNull();

    await click(button("Assign"));
    await click(await screen.findByRole("button", { name: "Ada Lovelace" }));
    expect(bulkUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ change: { assigneeId: "u-ada" } }));
  });

  it("moves only to open sprints and can clear the sprint field", async () => {
    renderBar();
    await click(button("Move"));
    expect(await screen.findByText("Move to sprint")).toBeTruthy();
    expect(button("Sprint 1")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sprint 2" })).toBeNull();
    await click(button("Sprint 1"));
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { sprintId: "s-1" } }));

    await click(button("Move"));
    await click(await screen.findByRole("button", { name: "Clear field" }));
    expect(bulkUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ change: { sprintId: null } }));
  });

  it("sets or clears release and component fields", async () => {
    renderBar();
    await click(button("Release"));
    await click(await screen.findByRole("button", { name: "v1.0" }));
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { releaseId: "r-1" } }));

    await click(button("Release"));
    await click(await screen.findByRole("button", { name: "Clear field" }));
    expect(bulkUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ change: { releaseId: null } }));

    await click(button("Component"));
    await click(await screen.findByRole("button", { name: "API" }));
    expect(bulkUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ change: { componentId: "c-1" } }));

    await click(button("Component"));
    await click(await screen.findByRole("button", { name: "Clear field" }));
    expect(bulkUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ change: { componentId: null } }));
  });

  it("replaces labels on all selected tickets and resets the checks when reopened", async () => {
    renderBar();
    await click(button("Labels"));
    expect(await screen.findByText("Replaces labels on all selected tickets.")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "bug" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "urgent" }));
    await click(button("Apply"));
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { labelIds: ["l-1", "l-2"] } }));

    await click(button("Labels"));
    expect((screen.getByRole("checkbox", { name: "bug" }) as HTMLButtonElement).getAttribute("aria-checked")).toBe("false");
  });

  it("requires a date before applying a due date and offers a clear action", async () => {
    renderBar();
    await click(button("Due date"));
    expect(await screen.findByRole("dialog")).toBeTruthy();
    const apply = button("Apply") as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.change(within(await screen.findByRole("dialog")).getByLabelText("Due date"), {
      target: { value: "2026-12-31" },
    });
    expect(apply.disabled).toBe(false);
    await click(apply);
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { dueDate: "2026-12-31" } }));

    await click(button("Due date"));
    await click(button("Clear field"));
    expect(bulkUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ change: { dueDate: null } }));
  });

  it("validates and parses custom field values by field kind", async () => {
    renderBar();
    await click(button("Custom field"));
    expect(await screen.findByText("Field")).toBeTruthy();
    const fieldSelect = screen.getAllByRole("combobox")[0] as HTMLSelectElement;
    expect(fieldSelect.value).toBe("cf-1");
    expect((button("Apply") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "5" } });
    expect((button("Apply") as HTMLButtonElement).disabled).toBe(false);
    await click(button("Apply"));
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { customFields: { "cf-1": 5 } } }));

    await click(button("Custom field"));
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "cf-2" } });
    expect(screen.getByRole("option", { name: "Yes" })).toBeTruthy();
    expect((button("Apply") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "true" } });
    expect((button("Apply") as HTMLButtonElement).disabled).toBe(false);
    await click(button("Apply"));
    expect(bulkUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ change: { customFields: { "cf-2": true } } }));
  });

  it("keeps the selection on partial failure, localizes failure messages and retries only failed keys", async () => {
    bulkUpdate
      .mockResolvedValueOnce({
        ok: true,
        data: [
          { key: "ENG-1", status: "success", message: "applied" },
          { key: "ENG-2", status: "failed", message: "not_found" },
        ],
      })
      .mockResolvedValueOnce({
        ok: true,
        data: [{ key: "ENG-2", status: "success", message: "applied" }],
      });
    const { onClear } = renderBar();

    await click(button("Status"));
    await click(await screen.findByRole("button", { name: "Done" }));
    expect(screen.getByRole("status").textContent).toBe("1 succeeded · 1 failed");
    expect(screen.getByText("Ticket not found")).toBeTruthy();
    expect(onClear).not.toHaveBeenCalled();

    await click(button("Retry failed"));
    await waitFor(() => expect(bulkUpdate).toHaveBeenCalledTimes(2));
    expect(bulkUpdate).toHaveBeenLastCalledWith({
      workspaceId: "ws-1",
      projectKey: "ENG",
      keys: ["ENG-2"],
      change: { status: "done" },
    });
    expect(screen.getByRole("status").textContent).toBe("1 succeeded · 0 failed");
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("reports a server error with a toast, keeping the dialog open and the selection intact", async () => {
    bulkUpdate.mockResolvedValueOnce({ ok: false, error: { code: "forbidden", message: "You cannot edit these tickets" } });
    const { onClear } = renderBar();

    await click(button("Priority"));
    await click(await screen.findByRole("button", { name: "High" }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("You cannot edit these tickets"));
    expect(screen.getByRole("heading", { name: "Priority" })).toBeTruthy();
    expect((button("High") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
    expect(onClear).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  // Bug at components/tickets/bulk-selection-bar.tsx:70,114-121: dialog-local state
  // (`query`, `dueValue`) is never cleared when the dialog closes without applying,
  // so the people search (or a previously typed due date) reappears on reopen.
  it("clears the people search when the assignee dialog is closed without applying", async () => {
    renderBar();
    await click(button("Assign"));
    fireEvent.change(await screen.findByRole("textbox", { name: "Search people" }), { target: { value: "Ada" } });
    await click(button(en.common.close));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await click(button("Assign"));
    expect(((await screen.findByRole("textbox", { name: "Search people" })) as HTMLInputElement).value).toBe("");
  });
});
