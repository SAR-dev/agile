// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { toastSuccess, toastError } = vi.hoisted(() => ({ toastSuccess: vi.fn(), toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }));

import { SavedFiltersMenu, type StoredFilter } from "@/components/tickets/saved-filters-menu";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

function MenuHarness({
  initialStored = [],
  saved = [],
  buildParams = () => ({ open: "1", q: "login" }),
  onQuerySync = vi.fn(),
  onApplySaved = vi.fn(),
  onApplyFilterState = vi.fn(),
  onSaveStoredFilter,
  onToggleStoredShared,
  onDeleteStored,
  locale = "en",
}: {
  initialStored?: StoredFilter[];
  saved?: { id: string; label: string }[];
  buildParams?: () => Record<string, string>;
  onQuerySync?: (query: string) => void;
  onApplySaved?: (id: string) => void;
  onApplyFilterState?: (state: { params: Record<string, string> }) => void;
  onSaveStoredFilter?: (filter: StoredFilter) => unknown;
  onToggleStoredShared?: (filter: StoredFilter, shared: boolean) => unknown;
  onDeleteStored?: (filter: StoredFilter) => unknown;
  locale?: "en" | "ja";
}) {
  const [stored, setStored] = useState(initialStored);
  const messages = locale === "ja" ? ja : en;
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <SavedFiltersMenu
        saved={saved}
        stored={stored}
        buildParams={buildParams}
        onQuerySync={onQuerySync}
        onApplySaved={onApplySaved}
        onApplyFilterState={onApplyFilterState}
        onSaveStoredFilter={async (filter) => {
          const result = (await onSaveStoredFilter?.(filter)) ?? true;
          if (result !== false) {
            setStored((prev) => [...prev.filter((item) => !(item.mine !== false && item.label === filter.label)), filter]);
          }
          return result;
        }}
        onToggleStoredShared={async (filter, shared) => {
          await onToggleStoredShared?.(filter, shared);
          setStored((prev) => prev.map((item) => (item.id === filter.id ? { ...item, shared } : item)));
        }}
        onDeleteStored={async (filter) => {
          await onDeleteStored?.(filter);
          setStored((prev) => prev.filter((item) => item.id !== filter.id));
        }}
      />
    </NextIntlClientProvider>
  );
}

const openMenu = (name = en.tickets.filterSaved) => fireEvent.pointerDown(button(name), { button: 0, pointerType: "mouse" });

async function openSaveDialog(locale: "en" | "ja" = "en") {
  const messages = locale === "ja" ? ja : en;
  openMenu(messages.tickets.filterSaved);
  await click(await screen.findByRole("menuitem", { name: messages.tickets.filterSaveCurrent }));
  expect(await screen.findByRole("dialog")).toBeTruthy();
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe("saved filters menu", () => {
  it("explains the empty state and still offers to save the current filter", async () => {
    render(<MenuHarness />);
    openMenu();
    expect(await screen.findByText(en.tickets.filterSavedFilters)).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: en.tickets.filterNoSaved }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("menuitem", { name: en.tickets.filterSaveCurrent }).getAttribute("aria-disabled")).toBeNull();
  });

  it("applies a legacy saved filter by id and closes the menu", async () => {
    const onApplySaved = vi.fn();
    render(
      <MenuHarness
        saved={[
          { id: "mine", label: "My tickets" },
          { id: "open", label: "Open" },
        ]}
        onApplySaved={onApplySaved}
      />,
    );
    openMenu();
    await click(await screen.findByRole("menuitem", { name: "Open" }));
    expect(onApplySaved).toHaveBeenCalledWith("open");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });

  it("restores a stored filter's full params, syncs its query and closes the menu", async () => {
    const onApplyFilterState = vi.fn();
    const onQuerySync = vi.fn();
    render(
      <MenuHarness
        initialStored={[
          { id: "f-1", label: "My bugs", params: { open: "1", q: "login", sort: "priority" }, mine: true },
          { id: "f-2", label: "All open", params: { open: "1" }, mine: true },
        ]}
        onApplyFilterState={onApplyFilterState}
        onQuerySync={onQuerySync}
      />,
    );
    openMenu();
    await click(await screen.findByRole("button", { name: "My bugs" }));
    expect(onQuerySync).toHaveBeenCalledWith("login");
    expect(onApplyFilterState).toHaveBeenCalledWith({ params: { open: "1", q: "login", sort: "priority" } });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    openMenu();
    await click(await screen.findByRole("button", { name: "All open" }));
    expect(onQuerySync).toHaveBeenLastCalledWith("");
    expect(onApplyFilterState).toHaveBeenLastCalledWith({ params: { open: "1" } });
  });

  it("shows share and delete controls only for the user's own filters and toggles sharing", async () => {
    const onToggleStoredShared = vi.fn();
    const mine: StoredFilter = { id: "f-1", label: "Mine", params: { open: "1" }, shared: false, mine: true };
    const team: StoredFilter = { id: "f-2", label: "Team view", params: { open: "1" }, shared: true, mine: false };
    render(<MenuHarness initialStored={[mine, team]} onToggleStoredShared={onToggleStoredShared} />);

    openMenu();
    const mineRow = (await screen.findByRole("button", { name: "Mine" })).closest("div") as HTMLElement;
    const teamRow = screen.getByRole("button", { name: /Team view/ }).closest("div") as HTMLElement;
    expect(screen.getAllByRole("button", { name: en.tickets.filterDeleteSaved }).length).toBe(1);
    expect(within(teamRow).queryByRole("button", { name: en.tickets.filterDeleteSaved })).toBeNull();
    expect(within(teamRow).queryByRole("button", { name: en.tickets.filterShare })).toBeNull();

    await click(within(mineRow).getByRole("button", { name: en.tickets.filterShare }));
    expect(onToggleStoredShared).toHaveBeenCalledWith(mine, true);
    expect(within(mineRow).getByRole("button", { name: en.tickets.filterUnshare })).toBeTruthy();
    expect(within(mineRow).getByText("(shared)")).toBeTruthy();

    await click(within(mineRow).getByRole("button", { name: en.tickets.filterUnshare }));
    expect(onToggleStoredShared).toHaveBeenLastCalledWith({ ...mine, shared: true }, false);
  });

  it("marks a delete action busy while it is pending and removes the filter afterwards", async () => {
    let resolveDelete: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
      resolveDelete = resolve;
    });
    const onDeleteStored = vi.fn(() => pending);
    const mine: StoredFilter = { id: "f-1", label: "Mine", params: { open: "1" }, mine: true };
    render(<MenuHarness initialStored={[mine]} onDeleteStored={onDeleteStored} />);

    openMenu();
    const remove = await screen.findByRole("button", { name: en.tickets.filterDeleteSaved });
    await click(remove);
    expect(onDeleteStored).toHaveBeenCalledWith(mine);
    const busyRemove = screen.getByRole("button", { name: en.tickets.filterDeleteSaved }) as HTMLButtonElement;
    expect(busyRemove.getAttribute("aria-busy")).toBe("true");
    expect(busyRemove.disabled).toBe(true);

    await act(async () => {
      resolveDelete();
    });
    expect(screen.queryByRole("button", { name: "Mine" })).toBeNull();
  });

  it("saves a trimmed name with the current params and share option, confirming with a toast", async () => {
    const onSaveStoredFilter = vi.fn((filter: StoredFilter) => filter);
    render(
      <MenuHarness
        buildParams={() => ({ open: "1", q: "login" })}
        onSaveStoredFilter={(filter) => {
          onSaveStoredFilter(filter);
          return true;
        }}
      />,
    );
    await openSaveDialog();
    const save = button(en.tickets.save) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const name = screen.getByRole("textbox", { name: en.tickets.filterNameAria });
    expect((name as HTMLInputElement).placeholder).toBe(en.tickets.filterNamePlaceholder);
    fireEvent.change(name, { target: { value: "   " } });
    expect(save.disabled).toBe(true);

    fireEvent.change(name, { target: { value: "  My login bugs  " } });
    fireEvent.click(screen.getByRole("checkbox", { name: en.tickets.filterShareWithWorkspace }));
    expect(screen.getByRole("checkbox", { name: en.tickets.filterShareWithWorkspace }).getAttribute("aria-checked")).toBe("true");
    expect(save.disabled).toBe(false);
    await click(save);

    expect(onSaveStoredFilter).toHaveBeenCalledWith(
      expect.objectContaining({
        id: expect.stringMatching(/^stored:/),
        label: "My login bugs",
        params: { open: "1", q: "login" },
        shared: true,
        mine: true,
      }),
    );
    expect(toastSuccess).toHaveBeenCalledWith(en.tickets.filterSavedToast);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect((name as HTMLInputElement).value).toBe("");

    openMenu();
    expect(await screen.findByRole("button", { name: /My login bugs/ })).toBeTruthy();
    expect(screen.getByText("(shared)")).toBeTruthy();
  });

  it("submits with Enter and replaces an existing own filter with the same label", async () => {
    const onApplyFilterState = vi.fn();
    const onSaveStoredFilter = vi.fn((filter: StoredFilter) => filter);
    render(
      <MenuHarness
        initialStored={[{ id: "f-1", label: "My bugs", params: { open: "1" }, mine: true }]}
        buildParams={() => ({ open: "1", q: "new" })}
        onApplyFilterState={onApplyFilterState}
        onSaveStoredFilter={(filter) => {
          onSaveStoredFilter(filter);
          return true;
        }}
      />,
    );
    await openSaveDialog();
    const name = screen.getByRole("textbox", { name: en.tickets.filterNameAria });
    fireEvent.change(name, { target: { value: "My bugs" } });
    fireEvent.keyDown(name, { key: "Enter" });
    await waitFor(() => expect(onSaveStoredFilter).toHaveBeenCalledTimes(1));
    expect(onSaveStoredFilter).toHaveBeenCalledWith(expect.objectContaining({ label: "My bugs", params: { open: "1", q: "new" } }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    openMenu();
    expect(screen.getAllByRole("button", { name: "My bugs" }).length).toBe(1);
    await click(screen.getByRole("button", { name: "My bugs" }));
    expect(onApplyFilterState).toHaveBeenCalledWith({ params: { open: "1", q: "new" } });
  });

  it("keeps the dialog and typed name open on save failure, rolls back the new row and refocuses the name", async () => {
    const onSaveStoredFilter = vi.fn().mockResolvedValue(false);
    render(
      <MenuHarness
        initialStored={[{ id: "f-1", label: "Existing", params: { open: "1" }, mine: true }]}
        onSaveStoredFilter={onSaveStoredFilter}
      />,
    );
    await openSaveDialog();
    const name = screen.getByRole("textbox", { name: en.tickets.filterNameAria }) as HTMLInputElement;
    fireEvent.change(name, { target: { value: "Broken view" } });
    fireEvent.click(screen.getByRole("checkbox", { name: en.tickets.filterShareWithWorkspace }));
    await click(button(en.tickets.save));
    await waitFor(() => expect(onSaveStoredFilter).toHaveBeenCalledTimes(1));

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(name.value).toBe("Broken view");
    expect(screen.getByRole("checkbox", { name: en.tickets.filterShareWithWorkspace }).getAttribute("aria-checked")).toBe("true");
    expect((button(en.tickets.save) as HTMLButtonElement).disabled).toBe(false);
    expect(toastSuccess).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(name));

    await click(button(en.tickets.cancel));
    openMenu();
    expect(await screen.findByRole("button", { name: "Existing" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Broken view/ })).toBeNull();
  });

  it("disables share and delete on an optimistic stored row that has not been persisted yet", async () => {
    render(<MenuHarness initialStored={[{ id: "stored:abc", label: "Saving view", params: { open: "1" }, mine: true }]} />);
    openMenu();
    expect(await screen.findByRole("button", { name: "Saving view" })).toBeTruthy();
    expect((button(en.tickets.filterShare) as HTMLButtonElement).disabled).toBe(true);
    expect((button(en.tickets.filterDeleteSaved) as HTMLButtonElement).disabled).toBe(true);
  });

  // Bug at components/tickets/saved-filters-menu.tsx:107,114: the optimistic merge
  // removes an existing own filter with the same label, but the failure rollback only
  // removes the new `stored:` row, so the original filter disappears from the menu.
  it("keeps the original own filter in the menu when saving over its name fails", async () => {
    render(
      <MenuHarness
        initialStored={[{ id: "f-1", label: "Existing", params: { open: "1" }, mine: true }]}
        onSaveStoredFilter={vi.fn().mockResolvedValue(false)}
      />,
    );
    await openSaveDialog();
    fireEvent.change(screen.getByRole("textbox", { name: en.tickets.filterNameAria }), { target: { value: "Existing" } });
    await click(button(en.tickets.save));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    await click(button(en.tickets.cancel));
    openMenu();
    expect(await screen.findByRole("button", { name: "Existing" })).toBeTruthy();
  });

  it("handles long Japanese filter names and queries end to end", async () => {
    const longQuery = 'status = "進行中" AND text ~ "ログイン画面のリダイレクトが失敗する長い日本語の検索クエリ" '.repeat(3).trim();
    const longLabel = "進行中かつログイン関連のバグを確認するための非常に長い保存済みフィルター名".repeat(3);
    const onApplyFilterState = vi.fn();
    const onQuerySync = vi.fn();
    const onSaveStoredFilter = vi.fn((filter: StoredFilter) => filter);
    render(
      <MenuHarness
        locale="ja"
        initialStored={[{ id: "f-1", label: longLabel, params: { q: longQuery }, shared: true, mine: true }]}
        buildParams={() => ({ q: longQuery })}
        onQuerySync={onQuerySync}
        onApplyFilterState={onApplyFilterState}
        onSaveStoredFilter={(filter) => {
          onSaveStoredFilter(filter);
          return true;
        }}
      />,
    );

    openMenu(ja.tickets.filterSaved);
    expect(await screen.findByText(ja.tickets.filterSavedFilters)).toBeTruthy();
    expect(screen.getByText(longLabel)).toBeTruthy();
    await click(screen.getByRole("button", { name: new RegExp(longLabel) }));
    expect(onQuerySync).toHaveBeenCalledWith(longQuery);
    expect(onApplyFilterState).toHaveBeenCalledWith({ params: { q: longQuery } });

    await openSaveDialog("ja");
    expect(screen.getByText(ja.tickets.filterSaveTitle)).toBeTruthy();
    const name = screen.getByRole("textbox", { name: ja.tickets.filterNameAria }) as HTMLInputElement;
    expect(name.placeholder).toBe(ja.tickets.filterNamePlaceholder);
    expect(screen.getByRole("checkbox", { name: ja.tickets.filterShareWithWorkspace })).toBeTruthy();
    fireEvent.change(name, { target: { value: `  ${longLabel}  ` } });
    await click(button(ja.tickets.save));
    expect(onSaveStoredFilter).toHaveBeenCalledWith(expect.objectContaining({ label: longLabel, params: { q: longQuery } }));
  });
});
