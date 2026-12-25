// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toggleStar: vi.fn(),
  moveTargets: vi.fn(),
  movePage: vi.fn(),
  setPermissions: vi.fn(),
  duplicatePage: vi.fn(),
  setOwner: vi.fn(),
  verifyPage: vi.fn(),
  clearVerification: vi.fn(),
  archivePage: vi.fn(),
  restorePage: vi.fn(),
  toggleWatch: vi.fn(),
  renamePage: vi.fn(),
  addTodo: vi.fn(),
  addToDayPlan: vi.fn(),
  startWorking: vi.fn(),
  endWorking: vi.fn(),
  clipboardWrite: vi.fn(),
}));

// A native select stands in for the Radix one, which jsdom cannot drive. The
// accessible name lives on SelectTrigger in the real component, so carry it onto <select>.
vi.mock("@/components/ui/select", async () => {
  const ReactRuntime = await import("react");
  const labelOf = (node: React.ReactNode): string | undefined => {
    for (const child of ReactRuntime.Children.toArray(node)) {
      if (!ReactRuntime.isValidElement(child)) continue;
      const props = child.props as { "aria-label"?: unknown; children?: React.ReactNode };
      if (typeof props["aria-label"] === "string") return props["aria-label"];
      const nested = labelOf(props.children);
      if (nested) return nested;
    }
    return undefined;
  };
  return {
    Select: ({
      value,
      onValueChange,
      disabled,
      children,
    }: {
      value: string;
      onValueChange?: (value: string) => void;
      disabled?: boolean;
      children: React.ReactNode;
    }) => (
      <select aria-label={labelOf(children)} value={value} disabled={disabled} onChange={(event) => onValueChange?.(event.target.value)}>
        {children}
      </select>
    ),
    SelectContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
    SelectItem: ({ value, children }: { value: string; children: React.ReactNode }) => <option value={value}>{children}</option>,
    SelectTrigger: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
    SelectValue: () => null,
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh, push: m.push }) }));
vi.mock("sonner", () => ({ toast: { success: m.toastSuccess, error: m.toastError } }));
vi.mock("@/app/actions/projects", () => ({ toggleStarAction: m.toggleStar }));
vi.mock("@/app/actions/todos", () => ({ addSourceTodoAction: m.addTodo }));
vi.mock("@/components/day-plan/use-day-plan-source", () => ({
  useDayPlanSource: () => ({
    busy: false,
    running: null,
    addToDayPlan: m.addToDayPlan,
    start: m.startWorking,
    end: m.endWorking,
  }),
}));
vi.mock("@/app/actions/wiki-pages", () => ({
  archivePageAction: m.archivePage,
  clearPageVerificationAction: m.clearVerification,
  duplicatePageAction: m.duplicatePage,
  movePageAction: m.movePage,
  moveTargetsAction: m.moveTargets,
  renamePageAction: m.renamePage,
  restorePageAction: m.restorePage,
  setPageOwnerAction: m.setOwner,
  setPagePermissionsAction: m.setPermissions,
  togglePageWatchAction: m.toggleWatch,
  verifyPageAction: m.verifyPage,
}));

import { PageActionsClient } from "@/components/wiki/page-actions-client";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const members = [
  { id: "u-ada", name: "Ada Lovelace", email: "ada@example.test" },
  { id: "u-mo", name: "Mo Khan", email: "mo@example.test" },
];

const baseProps: React.ComponentProps<typeof PageActionsClient> = {
  workspaceSlug: "acme",
  workspaceId: "ws-1",
  spaceKey: "ENG",
  spaceName: "Engineering",
  pageId: "p-1",
  archived: false,
  canEdit: true,
  canManage: true,
  title: "Onboarding handbook",
  ownerId: null,
  isVerified: false,
  canClearVerification: false,
  watching: false,
  watchCount: 4,
  starred: false,
  inheritSpaceAccess: true,
  pagePermissions: [],
  members,
  fullWidth: false,
  onToggleFullWidth: vi.fn(),
};

const wrap = (ui: React.ReactNode, locale: "en" | "ja" = "en") => (
  <NextIntlClientProvider locale={locale} messages={locale === "ja" ? ja : en}>
    {ui}
  </NextIntlClientProvider>
);

const renderActions = (overrides: Partial<React.ComponentProps<typeof PageActionsClient>> = {}, locale: "en" | "ja" = "en") =>
  render(wrap(<PageActionsClient {...baseProps} {...overrides} />, locale));

const openMenu = (name = en.wikiPage.morePageActions) => {
  fireEvent.pointerDown(screen.getByRole("button", { name }), { button: 0, pointerType: "mouse" });
  return screen.findByRole("menu");
};

const selectItem = async (name: string) => {
  const menu = await openMenu();
  const item = within(menu).getByRole("menuitem", { name });
  await act(async () => {
    fireEvent.click(item);
  });
};

const fail = (message: string) => ({ ok: false as const, error: { code: "forbidden" as const, message } });

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(navigator, "clipboard", { value: { writeText: m.clipboardWrite }, configurable: true });
});

beforeEach(() => {
  vi.resetAllMocks();
  m.toggleStar.mockResolvedValue({ ok: true, data: { starred: true } });
  m.moveTargets.mockResolvedValue({ ok: true, data: [{ id: "p-2", title: "Parent chapter" }] });
  m.movePage.mockResolvedValue({ ok: true });
  m.setPermissions.mockResolvedValue({ ok: true });
  m.duplicatePage.mockResolvedValue({ ok: true, data: { id: "p-copy", title: "Copy of handbook" } });
  m.setOwner.mockResolvedValue({ ok: true });
  m.verifyPage.mockResolvedValue({ ok: true });
  m.clearVerification.mockResolvedValue({ ok: true });
  m.archivePage.mockResolvedValue({ ok: true });
  m.restorePage.mockResolvedValue({ ok: true });
  m.toggleWatch.mockResolvedValue({ ok: true, data: { watching: true, count: 5 } });
  m.renamePage.mockResolvedValue({ ok: true });
  m.addTodo.mockResolvedValue({ ok: true, data: { todo: { id: "todo-1" }, created: true } });
  m.clipboardWrite.mockResolvedValue(undefined);
});

afterEach(() => cleanup());

describe("page header actions", () => {
  it("shows Edit for an editor and toggles the full-width layout control", () => {
    const onToggleFullWidth = vi.fn();
    renderActions({ onToggleFullWidth });

    const edit = screen.getByRole("link", { name: en.wikiPage.edit });
    expect(edit.getAttribute("href")).toBe("/w/acme/wiki/ENG/p-1/edit");

    const fullWidth = screen.getByRole("button", { name: en.wikiPage.fullWidth });
    expect(fullWidth.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(fullWidth);
    expect(onToggleFullWidth).toHaveBeenCalledTimes(1);

    cleanup();
    renderActions({ fullWidth: true, onToggleFullWidth });
    expect(screen.getByRole("button", { name: en.wikiPage.fullWidth }).getAttribute("aria-pressed")).toBe("true");
  });

  it("hides Edit for a read-only viewer and for an archived page", async () => {
    renderActions({ canEdit: false });
    expect(screen.queryByRole("link", { name: en.wikiPage.edit })).toBeNull();

    cleanup();
    renderActions({ archived: true });
    expect(screen.queryByRole("link", { name: en.wikiPage.edit })).toBeNull();
    const menu = await openMenu();
    expect(within(menu).queryByRole("menuitem", { name: en.wikiPage.archivePage })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: en.wikiPage.restorePage })).toBeTruthy();
  });

  it("stars and unstars the page, reporting server failures", async () => {
    renderActions();
    const star = screen.getByRole("button", { name: en.wikiPage.starPage });
    expect(star.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      fireEvent.click(star);
    });
    expect(m.toggleStar).toHaveBeenCalledWith({ workspaceId: "ws-1", targetType: "page", targetId: "p-1" });
    expect(screen.getByRole("button", { name: en.wikiPage.unstarPage }).getAttribute("aria-pressed")).toBe("true");
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.pageStarred);

    m.toggleStar.mockResolvedValueOnce({ ok: true, data: { starred: false } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.wikiPage.unstarPage }));
    });
    expect(screen.getByRole("button", { name: en.wikiPage.starPage }).getAttribute("aria-pressed")).toBe("false");
    expect(m.toastSuccess).toHaveBeenLastCalledWith(en.wikiPage.pageUnstarred);

    m.toggleStar.mockResolvedValueOnce(fail("Cannot star"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.wikiPage.starPage }));
    });
    expect(m.toastError).toHaveBeenCalledWith("Cannot star");
    expect(screen.getByRole("button", { name: en.wikiPage.starPage }).getAttribute("aria-pressed")).toBe("false");
  });

  it("toggles the watch subscription and rolls back the count on failure", async () => {
    renderActions();
    const watch = screen.getByRole("button", { name: /Watch page 4/ });
    expect(watch.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      fireEvent.click(watch);
    });
    expect(m.toggleWatch).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1" });
    expect(screen.getByRole("button", { name: /Watching page 5/ }).getAttribute("aria-pressed")).toBe("true");
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.watchingPage);

    m.toggleWatch.mockResolvedValueOnce(fail("Watch failed"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Watching page 5/ }));
    });
    expect(m.toastError).toHaveBeenCalledWith("Watch failed");
    // The failed unwatch leaves the previously confirmed state intact.
    expect(screen.getByRole("button", { name: /Watching page 5/ }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("page actions menu for every viewer", () => {
  it("scrolls to comments, links history/print/markdown export and copies the page link", async () => {
    const comments = document.createElement("div");
    comments.id = "comments";
    document.body.append(comments);
    const scrollIntoView = vi.fn();
    comments.scrollIntoView = scrollIntoView;

    renderActions();
    const menu = await openMenu();
    expect(within(menu).getByRole("menuitem", { name: en.wikiPage.history }).getAttribute("href")).toBe("/w/acme/wiki/ENG/p-1/history");
    const print = within(menu).getByRole("menuitem", { name: en.wikiPage.printPage });
    expect(print.getAttribute("href")).toBe("/w/acme/wiki/ENG/p-1/print");
    expect(print.getAttribute("target")).toBe("_blank");
    const download = within(menu).getByRole("menuitem", { name: en.wikiPage.downloadMarkdown });
    expect(download.getAttribute("href")).toBe("/w/acme/wiki/ENG/p-1/export");
    expect(download.hasAttribute("download")).toBe(true);

    await act(async () => {
      fireEvent.click(within(menu).getByRole("menuitem", { name: en.wikiPage.comment }));
    });
    expect(scrollIntoView).toHaveBeenCalledTimes(1);

    await selectItem(en.wikiPage.copyPageLink);
    expect(m.clipboardWrite).toHaveBeenCalledWith(`${window.location.origin}/w/acme/wiki/ENG/p-1`);
    expect(m.toastSuccess).toHaveBeenCalledWith(en.common.copied);
    comments.remove();
  });

  it("toasts a copy failure when the clipboard rejects", async () => {
    m.clipboardWrite.mockRejectedValueOnce(new Error("denied"));
    renderActions();
    await selectItem(en.wikiPage.copyPageLink);
    expect(m.toastError).toHaveBeenCalledWith(en.common.copyFailed);
  });

  it("adds the page to to-dos and the day plan", async () => {
    renderActions();
    await selectItem(en.todos.addToTodo);
    expect(m.addTodo).toHaveBeenCalledWith({ workspaceId: "ws-1", sourceType: "page", sourceId: "p-1" });

    const menu = await openMenu();
    await act(async () => {
      fireEvent.click(within(menu).getByRole("menuitem", { name: en.dayPlan.addToDayPlan }));
    });
    expect(m.addToDayPlan).toHaveBeenCalledWith();

    const secondMenu = await openMenu();
    await act(async () => {
      fireEvent.click(within(secondMenu).getByRole("menuitem", { name: en.dayPlan.startWorking }));
    });
    expect(m.startWorking).toHaveBeenCalledWith();
  });

  it("surfaces an add-to-todo error", async () => {
    m.addTodo.mockResolvedValueOnce(fail("No to-do access"));
    renderActions();
    await selectItem(en.todos.addToTodo);
    expect(m.toastError).toHaveBeenCalledWith("No to-do access");
  });
});

describe("role-based visibility", () => {
  it("hides all editor and manager actions from a plain viewer", async () => {
    renderActions({ canEdit: false, canManage: false });
    const menu = await openMenu();
    expect(within(menu).getByRole("menuitem", { name: en.wikiPage.copyPageLink })).toBeTruthy();
    for (const label of [
      en.wikiPage.movePageEllipsis,
      en.wikiPage.renamePage,
      en.wikiPage.duplicatePage,
      en.wikiPage.restrictAccess,
      en.wikiPage.setPageOwner,
      en.wikiPage.markVerified,
      en.wikiPage.archivePage,
    ]) {
      expect(within(menu).queryByRole("menuitem", { name: label })).toBeNull();
    }
  });

  it("shows restriction controls only to a manager, and edit controls to an editor", async () => {
    renderActions({ canEdit: false, canManage: true });
    const managerMenu = await openMenu();
    expect(within(managerMenu).getByRole("menuitem", { name: en.wikiPage.restrictAccess })).toBeTruthy();
    expect(within(managerMenu).queryByRole("menuitem", { name: en.wikiPage.renamePage })).toBeNull();

    fireEvent.keyDown(managerMenu, { key: "Escape" });
    cleanup();

    renderActions({ canEdit: true, canManage: false });
    const editorMenu = await openMenu();
    expect(within(editorMenu).queryByRole("menuitem", { name: en.wikiPage.restrictAccess })).toBeNull();
    expect(within(editorMenu).getByRole("menuitem", { name: en.wikiPage.renamePage })).toBeTruthy();
    expect(within(editorMenu).getByRole("menuitem", { name: en.wikiPage.setPageOwner })).toBeTruthy();
    expect(within(editorMenu).getByRole("menuitem", { name: en.wikiPage.markVerified })).toBeTruthy();
  });

  it("offers restore instead of archive/duplicate on an archived page", async () => {
    renderActions({ archived: true });
    const menu = await openMenu();
    expect(within(menu).getByRole("menuitem", { name: en.wikiPage.restorePage })).toBeTruthy();
    expect(within(menu).queryByRole("menuitem", { name: en.wikiPage.archivePage })).toBeNull();
    expect(within(menu).queryByRole("menuitem", { name: en.wikiPage.duplicatePage })).toBeNull();
    expect(within(menu).queryByRole("menuitem", { name: en.wikiPage.markVerified })).toBeNull();
    expect(within(menu).getByRole("menuitem", { name: en.wikiPage.renamePage })).toBeTruthy();
  });

  it("only offers clear verification when the page is verified and the viewer may clear it", async () => {
    renderActions({ isVerified: true, canClearVerification: false });
    const menu = await openMenu();
    expect(within(menu).queryByRole("menuitem", { name: en.wikiPage.clearVerification })).toBeNull();

    fireEvent.keyDown(menu, { key: "Escape" });
    cleanup();

    renderActions({ isVerified: true, canClearVerification: true });
    expect(within(await openMenu()).getByRole("menuitem", { name: en.wikiPage.clearVerification })).toBeTruthy();
  });
});

describe("editor dialogs and confirmations", () => {
  it("moves the page to the selected parent and refreshes", async () => {
    renderActions();
    await selectItem(en.wikiPage.movePageEllipsis);

    expect(screen.getByRole("dialog", { name: en.wikiPage.movePage })).toBeTruthy();
    expect(screen.getByText(en.wikiPage.chooseParentWithin.replace("{space}", "Engineering"))).toBeTruthy();
    const parentSelect = screen.getByRole("combobox", { name: en.wikiPage.targetParentPage }) as HTMLSelectElement;
    expect(parentSelect.value).toBe("none");
    fireEvent.change(parentSelect, { target: { value: "p-2" } });

    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.movePage }));
    await waitFor(() =>
      expect(m.movePage).toHaveBeenCalledWith({
        workspaceId: "ws-1",
        spaceKey: "ENG",
        pageId: "p-1",
        parentId: "p-2",
        beforeId: null,
      }),
    );
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiSpace.pageMoved);
    expect(m.refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("toasts a move failure and keeps the dialog open", async () => {
    m.movePage.mockResolvedValueOnce(fail("Cannot move"));
    renderActions();
    await selectItem(en.wikiPage.movePageEllipsis);
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.movePage }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("Cannot move"));
    expect(screen.getByRole("dialog", { name: en.wikiPage.movePage })).toBeTruthy();
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("toasts a target-load failure instead of showing an empty move dialog", async () => {
    m.moveTargets.mockResolvedValueOnce(fail("Tree unavailable"));
    renderActions();
    await selectItem(en.wikiPage.movePageEllipsis);
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("Tree unavailable"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("saves per-member page restrictions when inheritance is turned off", async () => {
    renderActions({
      inheritSpaceAccess: true,
      pagePermissions: [{ userId: "u-mo", name: "Mo Khan", email: "mo@example.test", access: "edit" }],
    });
    await selectItem(en.wikiPage.restrictAccess);

    expect(screen.getByText(en.wikiPage.restrictDescription)).toBeTruthy();
    const inherit = screen.getByRole("checkbox", { name: en.wikiPage.inheritSpaceAccess });
    expect(inherit.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByRole("combobox", { name: en.wikiPage.accessFor.replace("{name}", "Ada Lovelace") })).toBeNull();

    fireEvent.click(inherit);
    expect(inherit.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("combobox", { name: en.wikiPage.accessFor.replace("{name}", "Ada Lovelace") })).toBeTruthy();
    expect((screen.getByRole("combobox", { name: en.wikiPage.accessFor.replace("{name}", "Mo Khan") }) as HTMLSelectElement).value).toBe(
      "edit",
    );
    fireEvent.change(screen.getByRole("combobox", { name: en.wikiPage.accessFor.replace("{name}", "Ada Lovelace") }), {
      target: { value: "view" },
    });

    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.saveRestrictions }));
    await waitFor(() =>
      expect(m.setPermissions).toHaveBeenCalledWith({
        workspaceId: "ws-1",
        spaceKey: "ENG",
        pageId: "p-1",
        inheritSpaceAccess: false,
        grants: [
          { userId: "u-ada", access: "view" },
          { userId: "u-mo", access: "edit" },
        ],
      }),
    );
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.restrictionsSaved);
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it("clears all grants when inheriting space access, and toasts a save error", async () => {
    m.setPermissions.mockResolvedValueOnce(fail("Restrictions locked"));
    renderActions({ inheritSpaceAccess: true });
    await selectItem(en.wikiPage.restrictAccess);
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.saveRestrictions }));

    await waitFor(() =>
      expect(m.setPermissions).toHaveBeenCalledWith({
        workspaceId: "ws-1",
        spaceKey: "ENG",
        pageId: "p-1",
        inheritSpaceAccess: true,
        grants: [],
      }),
    );
    expect(m.toastError).toHaveBeenCalledWith("Restrictions locked");
    expect(screen.getByRole("dialog", { name: en.wikiPage.restrictAccess })).toBeTruthy();
  });

  it("renames the page from the prefilled dialog and shows inline errors on failure", async () => {
    renderActions({ title: "Onboarding handbook" });
    await selectItem(en.wikiPage.renamePage);

    const titleInput = screen.getByRole("textbox", { name: en.wikiPage.pageTitle }) as HTMLInputElement;
    expect(titleInput.value).toBe("Onboarding handbook");
    fireEvent.change(titleInput, { target: { value: "  Updated handbook  " } });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.save }));
    await waitFor(() =>
      expect(m.renamePage).toHaveBeenCalledWith({
        workspaceId: "ws-1",
        spaceKey: "ENG",
        pageId: "p-1",
        title: "Updated handbook",
      }),
    );
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.renamedPage);
    expect(m.refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    m.renamePage.mockResolvedValueOnce(fail("Title already used"));
    await selectItem(en.wikiPage.renamePage);
    fireEvent.change(screen.getByRole("textbox", { name: en.wikiPage.pageTitle }), { target: { value: "Duplicate" } });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.save }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Title already used");
    expect(screen.getByRole("dialog", { name: en.wikiPage.renamePage })).toBeTruthy();
  });

  it("sets and clears the page owner", async () => {
    renderActions({ ownerId: "u-ada" });
    await selectItem(en.wikiPage.setPageOwner);

    expect(screen.getByRole("dialog", { name: en.wikiPage.setPageOwner })).toBeTruthy();
    expect((screen.getByRole("combobox", { name: en.wikiPage.pageOwner }) as HTMLSelectElement).value).toBe("u-ada");
    fireEvent.change(screen.getByRole("combobox", { name: en.wikiPage.pageOwner }), { target: { value: "u-mo" } });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.saveOwner }));
    await waitFor(() => expect(m.setOwner).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1", ownerId: "u-mo" }));
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.ownerSaved);
    expect(m.refresh).toHaveBeenCalledTimes(1);

    m.setOwner.mockResolvedValueOnce(fail("Owner locked"));
    await selectItem(en.wikiPage.setPageOwner);
    expect((screen.getByRole("combobox", { name: en.wikiPage.pageOwner }) as HTMLSelectElement).value).toBe("u-ada");
    fireEvent.change(screen.getByRole("combobox", { name: en.wikiPage.pageOwner }), { target: { value: "none" } });
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.saveOwner }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("Owner locked"));
    expect(m.setOwner).toHaveBeenLastCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1", ownerId: null });
  });

  it("duplicates the page and navigates to the new copy, or toasts a failure", async () => {
    renderActions();
    await selectItem(en.wikiPage.duplicatePage);
    await waitFor(() => expect(m.duplicatePage).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1" }));
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.pageDuplicated.replace("{title}", "Copy of handbook"));
    expect(m.push).toHaveBeenCalledWith("/w/acme/wiki/ENG/p-copy");

    m.duplicatePage.mockResolvedValueOnce(fail("Duplicate denied"));
    await selectItem(en.wikiPage.duplicatePage);
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("Duplicate denied"));
    expect(m.push).toHaveBeenCalledTimes(1);
  });

  it("marks the page verified and reports a failure", async () => {
    renderActions();
    await selectItem(en.wikiPage.markVerified);
    await waitFor(() => expect(m.verifyPage).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1" }));
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.pageVerified);
    expect(m.refresh).toHaveBeenCalledTimes(1);

    m.verifyPage.mockResolvedValueOnce(fail("Verification denied"));
    await selectItem(en.wikiPage.markVerified);
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("Verification denied"));
  });

  it("confirms clearing verification before calling the action", async () => {
    renderActions({ isVerified: true, canClearVerification: true });
    await selectItem(en.wikiPage.clearVerification);

    expect(screen.getByRole("alertdialog", { name: en.wikiPage.clearVerificationTitle })).toBeTruthy();
    expect(screen.getByText(en.wikiPage.clearVerificationBody)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(m.clearVerification).not.toHaveBeenCalled();

    await selectItem(en.wikiPage.clearVerification);
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.clearVerification }));
    await waitFor(() => expect(m.clearVerification).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1" }));
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.verificationCleared);
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it("asks before archiving and restores instead when the page is archived", async () => {
    renderActions();
    await selectItem(en.wikiPage.archivePage);
    expect(screen.getByRole("alertdialog", { name: en.wikiPage.archiveTitle })).toBeTruthy();
    expect(screen.getByText(en.wikiPage.archiveBody)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.archive }));
    await waitFor(() => expect(m.archivePage).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1" }));
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.pageArchived);
    expect(m.refresh).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    m.archivePage.mockResolvedValueOnce(fail("Archive blocked"));
    await selectItem(en.wikiPage.archivePage);
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.archive }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalledWith("Archive blocked"));
    expect(screen.getByRole("alertdialog", { name: en.wikiPage.archiveTitle })).toBeTruthy();

    cleanup();
    renderActions({ archived: true });
    await selectItem(en.wikiPage.restorePage);
    expect(screen.getByRole("alertdialog", { name: en.wikiPage.restoreTitle })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.wikiPage.restore }));
    await waitFor(() => expect(m.restorePage).toHaveBeenCalledWith({ workspaceId: "ws-1", spaceKey: "ENG", pageId: "p-1" }));
    expect(m.toastSuccess).toHaveBeenCalledWith(en.wikiPage.pageRestored);
  });
});

describe("Japanese localization", () => {
  it("localizes menu items and the archive confirmation", async () => {
    renderActions({}, "ja");
    const menu = await openMenu(ja.wikiPage.morePageActions);
    expect(within(menu).getByRole("menuitem", { name: ja.wikiPage.copyPageLink })).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(menu).getByRole("menuitem", { name: ja.wikiPage.archivePage }));
    });
    expect(screen.getByRole("alertdialog", { name: ja.wikiPage.archiveTitle })).toBeTruthy();
    expect(screen.getByRole("button", { name: ja.wikiPage.archive })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: ja.common.cancel }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});
