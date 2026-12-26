// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { toastSuccess, toastError } = vi.hoisted(() => ({ toastSuccess: vi.fn(), toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }));

import { FilterBar } from "@/components/tickets/filter-bar";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});

function renderBar(props: Partial<React.ComponentProps<typeof FilterBar>> = {}, locale: "en" | "ja" = "en") {
  const messages = locale === "ja" ? ja : en;
  const handlers = {
    onQueryChange: vi.fn(),
    onQuerySubmit: vi.fn(),
    onToggleFilter: vi.fn(),
    onApplySaved: vi.fn(),
    onApplyFilterState: vi.fn(),
    onSaveStoredFilter: vi.fn(),
    onSortChange: vi.fn(),
    onGroupByChange: vi.fn(),
    onToggleColumn: vi.fn(),
    onClearFilters: vi.fn(),
  };
  render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <FilterBar {...handlers} {...props} />
    </NextIntlClientProvider>,
  );
  return handlers;
}

const button = (name: string) => screen.getByRole("button", { name });
const openMenu = (name: string) => fireEvent.pointerDown(button(name), { button: 0, pointerType: "mouse" });
const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

function ChipsHarness({
  labels,
  onToggle,
  onClear,
}: {
  labels: Record<string, string>;
  onToggle: (id: string) => void;
  onClear: () => void;
}) {
  const [active, setActive] = useState(["open", "bug", "high"]);
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <FilterBar
        filters={[...active.map((id) => ({ id, label: labels[id], active: true })), { id: "inactive", label: "Inactive", active: false }]}
        onToggleFilter={(id) => {
          setActive((prev) => prev.filter((item) => item !== id));
          onToggle(id);
        }}
        onClearFilters={() => {
          setActive([]);
          onClear();
        }}
      />
    </NextIntlClientProvider>
  );
}

function ColumnsHarness({ onToggleColumn }: { onToggleColumn: (column: string) => void }) {
  const [hidden, setHidden] = useState<string[]>([]);
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <FilterBar
        columns={["Key", "Summary", "Status"]}
        hiddenColumns={hidden}
        onToggleColumn={(column) => {
          setHidden((prev) => (prev.includes(column) ? prev.filter((item) => item !== column) : [...prev, column]));
          onToggleColumn(column);
        }}
      />
    </NextIntlClientProvider>
  );
}

describe("filter bar", () => {
  it("shows the search box, its accessible hint, help content and an optional filter sheet", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <FilterBar />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("textbox", { name: en.tickets.searchTickets })).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.filters.button })).toBeNull();
    cleanup();

    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <FilterBar
          searchPlaceholder="Search by key or JQL"
          searchHint="Press Enter to search"
          searchHelp={<span>JQL help</span>}
          filterSheet={<button type="button">Open filter sheet</button>}
        />
      </NextIntlClientProvider>,
    );
    const search = screen.getByRole("textbox", { name: en.tickets.searchTickets });
    expect((search as HTMLInputElement).placeholder).toBe("Search by key or JQL");
    const hint = screen.getByRole("status");
    expect(hint.textContent).toBe("Press Enter to search");
    expect(search.getAttribute("aria-describedby")).toBe(hint.id);
    expect(screen.getByText("JQL help")).toBeTruthy();
    expect(button("Open filter sheet")).toBeTruthy();
  });

  it("reports text/JQL input changes, submits on Enter and clears the query with the Clear button", () => {
    const { onQueryChange, onQuerySubmit } = renderBar();
    const search = screen.getByRole("textbox", { name: en.tickets.searchTickets }) as HTMLInputElement;
    const jql = 'assignee = ada AND status = "In progress"';
    fireEvent.change(search, { target: { value: jql } });
    expect(search.value).toBe(jql);
    expect(onQueryChange).toHaveBeenCalledWith(jql);
    expect(screen.queryByRole("button", { name: en.tickets.clear })).toBeTruthy();

    fireEvent.keyDown(search, { key: "Enter" });
    expect(onQuerySubmit).toHaveBeenCalledTimes(1);
    expect(onQuerySubmit).toHaveBeenCalledWith(jql);

    fireEvent.click(button(en.tickets.clear));
    expect(search.value).toBe("");
    expect(onQueryChange).toHaveBeenLastCalledWith("");
    expect(onQuerySubmit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: en.tickets.clear })).toBeNull();
  });

  it("does not submit a search on the Enter that confirms IME composition", () => {
    const { onQuerySubmit } = renderBar({ query: "検索" });
    const search = screen.getByRole("textbox", { name: en.tickets.searchTickets });
    const composing = new KeyboardEvent("keydown", { key: "Enter", bubbles: true });
    Object.defineProperty(composing, "isComposing", { value: true });
    fireEvent(search, composing);
    expect(onQuerySubmit).not.toHaveBeenCalled();

    fireEvent.keyDown(search, { key: "Enter" });
    expect(onQuerySubmit).toHaveBeenCalledWith("検索");
  });

  it("shows only active chips, removes one and clears all when several are active", async () => {
    const onToggle = vi.fn();
    const onClear = vi.fn();
    const labels: Record<string, string> = { open: "Open", bug: "Bug", high: "High priority" };
    render(<ChipsHarness labels={labels} onToggle={onToggle} onClear={onClear} />);
    expect(screen.queryByRole("button", { name: "Remove filter: Inactive" })).toBeNull();
    expect(button("Remove filter: Open")).toBeTruthy();
    expect(button("Remove filter: Bug")).toBeTruthy();
    expect(button("Remove filter: High priority")).toBeTruthy();
    expect(button(en.filters.clearAll)).toBeTruthy();

    await click(button("Remove filter: Bug"));
    expect(onToggle).toHaveBeenCalledWith("bug");
    expect(screen.queryByRole("button", { name: "Remove filter: Bug" })).toBeNull();
    expect(button("Remove filter: Open")).toBeTruthy();
    expect(button(en.filters.clearAll)).toBeTruthy();

    await click(button(en.filters.clearAll));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /^Remove filter:/ })).toBeNull();
    expect(screen.queryByRole("button", { name: en.filters.clearAll })).toBeNull();
  });

  it("does not show Clear all for a single active chip", () => {
    renderBar({ filters: [{ id: "open", label: "Open", active: true }], onClearFilters: undefined });
    expect(button("Remove filter: Open")).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.filters.clearAll })).toBeNull();
  });

  it("changes sort and grouping from translated menus while reporting canonical ids", async () => {
    const { onSortChange, onGroupByChange } = renderBar();
    expect(button("Sort: Updated")).toBeTruthy();
    expect(button("Group: None")).toBeTruthy();

    openMenu("Sort: Updated");
    expect(await screen.findByText("Sort by")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Due date" })).toBeTruthy();
    await click(screen.getByRole("menuitem", { name: "Priority" }));
    expect(onSortChange).toHaveBeenCalledWith("Priority");
    expect(button("Sort: Priority")).toBeTruthy();

    openMenu("Group: None");
    expect(await screen.findByText("Group by")).toBeTruthy();
    await click(screen.getByRole("menuitem", { name: "Status" }));
    expect(onGroupByChange).toHaveBeenCalledWith("Status");
    expect(button("Group: Status")).toBeTruthy();
  });

  it("reflects parent-controlled column visibility when toggling the Columns menu", async () => {
    const onToggleColumn = vi.fn();
    render(<ColumnsHarness onToggleColumn={onToggleColumn} />);
    openMenu(en.tickets.filterColumns);
    expect(await screen.findByText(en.tickets.filterVisibleColumns)).toBeTruthy();
    expect(screen.getByRole("menuitemcheckbox", { name: "Key" }).getAttribute("aria-checked")).toBe("true");
    await click(screen.getByRole("menuitemcheckbox", { name: "Key" }));
    expect(onToggleColumn).toHaveBeenCalledWith("Key");

    openMenu(en.tickets.filterColumns);
    expect((await screen.findByRole("menuitemcheckbox", { name: "Key" })).getAttribute("aria-checked")).toBe("false");
    await click(screen.getByRole("menuitemcheckbox", { name: "Key" }));
    expect(onToggleColumn).toHaveBeenCalledTimes(2);

    openMenu(en.tickets.filterColumns);
    expect((await screen.findByRole("menuitemcheckbox", { name: "Key" })).getAttribute("aria-checked")).toBe("true");
  });

  // Bug at components/tickets/filter-bar.tsx:207: the hidden-column toggle is inverted
  // (`hidden.includes(column) ? [...hidden, column] : hidden.filter(...)`), so without a
  // parent-controlled hiddenColumns list the checkbox can never change from its initial state.
  it("hides a column from the Columns menu when hiddenColumns is uncontrolled", async () => {
    renderBar({ columns: ["Key", "Summary"] });
    openMenu(en.tickets.filterColumns);
    await click(await screen.findByRole("menuitemcheckbox", { name: "Key" }));
    openMenu(en.tickets.filterColumns);
    expect((await screen.findByRole("menuitemcheckbox", { name: "Key" })).getAttribute("aria-checked")).toBe("false");
  });

  it("applies saved views, syncs the search box and snapshots paramsForSave when saving", async () => {
    const { onApplySaved, onApplyFilterState, onSaveStoredFilter } = renderBar({
      filters: [{ id: "open", label: "Open", active: true }],
      savedFilters: [{ id: "mine", label: "My tickets" }],
      storedFilters: [{ id: "f-1", label: "My bugs", params: { open: "1", q: "crash" }, mine: true }],
      paramsForSave: () => ({ open: "1", q: "login", sort: "updated" }),
    });
    const search = screen.getByRole("textbox", { name: en.tickets.searchTickets }) as HTMLInputElement;

    openMenu(en.tickets.filterSaved);
    await click(await screen.findByRole("menuitem", { name: "My tickets" }));
    expect(onApplySaved).toHaveBeenCalledWith("mine");

    openMenu(en.tickets.filterSaved);
    await click(await screen.findByRole("button", { name: "My bugs" }));
    expect(onApplyFilterState).toHaveBeenCalledWith({ params: { open: "1", q: "crash" } });
    expect(search.value).toBe("crash");

    openMenu(en.tickets.filterSaved);
    await click(await screen.findByRole("menuitem", { name: en.tickets.filterSaveCurrent }));
    fireEvent.change(await screen.findByRole("textbox", { name: en.tickets.filterNameAria }), { target: { value: "Login open" } });
    await click(button(en.tickets.save));
    expect(onSaveStoredFilter).toHaveBeenCalledWith(
      expect.objectContaining({ label: "Login open", params: { open: "1", q: "login", sort: "updated" }, mine: true }),
    );
  });

  it("renders translated controls and submits long Japanese text in Japanese locale", async () => {
    const { onQuerySubmit, onSortChange } = renderBar({}, "ja");
    expect(screen.getByRole("textbox", { name: ja.tickets.searchTickets })).toBeTruthy();
    expect(button("並び替え: 更新日")).toBeTruthy();
    expect(button("グループ: なし")).toBeTruthy();
    expect(button(ja.tickets.filterColumns)).toBeTruthy();
    expect(button(ja.tickets.filterSaved)).toBeTruthy();

    openMenu("並び替え: 更新日");
    expect(await screen.findByText(ja.tickets.filterSortBy)).toBeTruthy();
    await click(screen.getByRole("menuitem", { name: "優先度" }));
    expect(onSortChange).toHaveBeenCalledWith("Priority");
    expect(button("並び替え: 優先度")).toBeTruthy();

    const search = screen.getByRole("textbox", { name: ja.tickets.searchTickets });
    const query =
      'status = "進行中" AND text ~ "ログイン画面のリダイレクトが失敗する問題を再現するための長い検索クエリと日本語の概要" ORDER BY updated DESC';
    fireEvent.change(search, { target: { value: query } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(onQuerySubmit).toHaveBeenCalledWith(query);
  });
});
