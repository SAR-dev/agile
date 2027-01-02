// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Checklist } from "@/components/tickets/checklist";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const items = [
  { id: "i1", label: "First item", done: false },
  { id: "i2", label: "Second item", done: true },
];

const tc = en.sharedUi.checklist;
const ui = (props: Partial<React.ComponentProps<typeof Checklist>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Checklist items={items} {...props} />
    </NextIntlClientProvider>,
  );

describe("Checklist", () => {
  it("shows progress and an empty message", () => {
    ui({ items: [] });
    expect(screen.getByText(tc.title)).toBeTruthy();
    expect(screen.getByText(tc.empty)).toBeTruthy();
    expect(screen.getByText(tc.progress.replace("{done}", "0").replace("{total}", "0"))).toBeTruthy();
  });

  it("toggles an item through its checkbox", () => {
    const onToggle = vi.fn();
    ui({ onToggle });
    fireEvent.click(screen.getByRole("checkbox", { name: "First item" }));
    expect(onToggle).toHaveBeenCalledWith("i1", true);
  });

  it("adds a trimmed item on Enter and clears the field", async () => {
    const onAdd = vi.fn(async () => true);
    ui({ onAdd });
    const input = screen.getByLabelText(tc.addPlaceholder);
    fireEvent.change(input, { target: { value: "  New item  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith("New item"));
    expect((input as HTMLInputElement).value).toBe("");
  });

  it("keeps the draft when add returns false", async () => {
    const onAdd = vi.fn(async () => false);
    ui({ onAdd });
    const input = screen.getByLabelText(tc.addPlaceholder) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Retry" } });
    fireEvent.click(screen.getByRole("button", { name: tc.add }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1));
    expect(input.value).toBe("Retry");
  });

  it("edits an item on double-click and commits on Enter", async () => {
    const onEdit = vi.fn(async () => true);
    ui({ onEdit });
    fireEvent.doubleClick(screen.getByText("First item"));
    const input = screen.getByLabelText(tc.edit) as HTMLInputElement;
    expect(input.value).toBe("First item");
    fireEvent.change(input, { target: { value: "First updated" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(onEdit).toHaveBeenCalledWith("i1", "First updated"));
  });

  it("keeps editing when save returns false and cancels on Escape", async () => {
    const onEdit = vi.fn(async () => false);
    ui({ onEdit });
    fireEvent.doubleClick(screen.getByText("First item"));
    const input = screen.getByLabelText(tc.edit);
    fireEvent.change(input, { target: { value: "Still editing" } });
    await act(async () => {
      fireEvent.keyDown(input, { key: "Enter" });
    });
    expect(screen.getByLabelText(tc.edit)).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText(tc.edit), { key: "Escape" });
    expect(screen.queryByLabelText(tc.edit)).toBeNull();
  });

  it("moves and removes items", () => {
    const onMove = vi.fn();
    const onRemove = vi.fn();
    ui({ onMove, onRemove });
    fireEvent.click(screen.getAllByRole("button", { name: tc.moveDown })[0] as HTMLElement);
    expect(onMove).toHaveBeenCalledWith("i1", "down");
    fireEvent.click(screen.getAllByRole("button", { name: tc.remove })[0] as HTMLElement);
    expect(onRemove).toHaveBeenCalledWith("i1");
  });

  it("supports cancel and embedded mode", () => {
    const onCancel = vi.fn();
    const { rerender } = ui({ onCancel, onAdd: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: tc.cancel }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <Checklist items={items} embedded onCancel={onCancel} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByText(tc.title)).toBeNull();
  });
});
