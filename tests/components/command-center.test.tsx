// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const { paletteSearchAction, push, toastError, currentPath } = vi.hoisted(() => ({
  paletteSearchAction: vi.fn(),
  push: vi.fn(),
  toastError: vi.fn(),
  currentPath: { value: "/w/acme" },
}));

vi.mock("@/app/actions/search", () => ({ paletteSearchAction }));
vi.mock("next/navigation", () => ({
  usePathname: () => currentPath.value,
  useRouter: () => ({ push, refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: toastError, success: vi.fn(), custom: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@/components/system/shortcuts-dialog", () => ({ ShortcutsDialog: () => null }));
// The lazily loaded create dialog is replaced by a small stand-in so tests can
// observe when the palette opens it without importing the editor stack.
vi.mock("next/dynamic", () => ({
  default:
    () =>
    ({ open, projectKey, onOpenChange }: { open: boolean; projectKey?: string; onOpenChange: (open: boolean) => void }) =>
      open ? (
        <div role="dialog" aria-label="Create ticket dialog">
          <p>{`Project: ${projectKey ?? "none"}`}</p>
          <button type="button" onClick={() => onOpenChange(false)}>
            Close create
          </button>
        </div>
      ) : null,
}));

import { CommandCenter } from "@/components/shell/command-center";
import type { PaletteData } from "@/lib/search/service";
import { onEditRequest, openCreate, openPalette } from "@/lib/shortcuts";

const ENG_PROJECT = { id: "p-eng", key: "ENG", name: "Engineering", iconKey: null };
const OPS_PROJECT = { id: "p-ops", key: "OPS", name: "Operations", iconKey: null };
const TICKET = { id: "t-1", key: "ENG-42", title: "Fix login redirect", status: "open" };

const BASE: Omit<PaletteData, "tickets" | "pages" | "meetings"> = {
  workspaceId: "ws-1",
  projects: [ENG_PROJECT, OPS_PROJECT],
  people: [{ id: "u-ada", name: "Ada" }],
  firstProjectKey: "ENG",
};

const HITS = {
  tickets: [TICKET],
  pages: [{ id: "pg-1", title: "Release checklist", spaceKey: "DOCS" }],
  meetings: [{ id: "m-1", title: "Design sync", projectKey: null, meetingDate: "2026-12-25" }],
};

/** Mirrors paletteSearchAction's query filtering for tickets, pages and meetings. */
function paletteData(q = ""): PaletteData {
  const needle = q.trim().toLowerCase();
  const matches = (text: string) => !needle || text.toLowerCase().includes(needle);
  return {
    ...BASE,
    tickets: HITS.tickets.filter((ticket) => matches(ticket.title) || matches(ticket.key)),
    pages: HITS.pages.filter((page) => matches(page.title)),
    meetings: HITS.meetings.filter((meeting) => matches(meeting.title)),
  };
}

function renderCenter(ws = "acme", locale: "en" | "ja" = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "ja" ? ja : en}>
      <CommandCenter ws={ws} />
      {/* A text field outside the palette, to verify global shortcuts respect typing. */}
      <input aria-label="Composer" />
    </NextIntlClientProvider>,
  );
}

async function openWithHits() {
  fireEvent.keyDown(document, { key: "k", ctrlKey: true });
  await screen.findByText(TICKET.title);
}

const searchBox = () => screen.getByPlaceholderText(en.shell.searchOrJump);
const option = (name: string | RegExp) => screen.getByRole("option", { name });

beforeAll(() => {
  // cmdk needs these two browser APIs; jsdom has neither.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView ??= () => undefined;
});

beforeEach(() => {
  currentPath.value = "/w/acme";
  push.mockReset();
  toastError.mockReset();
  paletteSearchAction.mockReset();
  paletteSearchAction.mockImplementation(async ({ q }: { ws: string; q: string }) => ({ ok: true, data: paletteData(q) }));
});

afterEach(() => cleanup());

describe("command palette open and close", () => {
  it("toggles with Ctrl+K and shows the search field", () => {
    renderCenter();
    expect(screen.queryByRole("dialog", { name: en.common.commandPalette })).toBeNull();

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: en.common.commandPalette })).toBeTruthy();
    expect(searchBox()).toBeTruthy();
    expect((searchBox() as HTMLInputElement).value).toBe("");

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect(screen.queryByRole("dialog", { name: en.common.commandPalette })).toBeNull();
  });

  it("opens with Meta+K and closes on Escape", async () => {
    renderCenter();
    fireEvent.keyDown(document, { key: "K", metaKey: true });
    await screen.findByText(TICKET.title);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: en.common.commandPalette })).toBeNull();
  });

  it("opens with / and from the top-bar search event, but never while typing", () => {
    renderCenter();
    const composer = screen.getByLabelText("Composer");
    fireEvent.keyDown(composer, { key: "/" });
    fireEvent.keyDown(composer, { key: "c" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.keyDown(document.body, { key: "/" });
    expect(screen.getByRole("dialog", { name: en.common.commandPalette })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    act(() => openPalette());
    expect(screen.getByRole("dialog", { name: en.common.commandPalette })).toBeTruthy();
  });

  it("clears the typed query when the palette is closed and reopened", async () => {
    renderCenter();
    await openWithHits();
    fireEvent.change(searchBox(), { target: { value: "wiki" } });
    await waitFor(() => expect(paletteSearchAction).toHaveBeenCalledWith({ ws: "acme", q: "wiki" }));

    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    expect((searchBox() as HTMLInputElement).value).toBe("");
    await waitFor(() => expect(option(/Fix login redirect/)).toBeTruthy());
  });
});

describe("command palette results and filtering", () => {
  it("groups tickets, pages, meetings, projects and actions under their headings", async () => {
    renderCenter();
    await openWithHits();

    expect(screen.getByText(en.shell.tickets)).toBeTruthy();
    expect(screen.getByText(en.shell.pages)).toBeTruthy();
    expect(screen.getByText(en.nav.meetings)).toBeTruthy();
    expect(screen.getByText(en.shell.projects)).toBeTruthy();
    expect(screen.getByText(en.shell.actions)).toBeTruthy();

    expect(option(/ENG-42\s*Fix login redirect/)).toBeTruthy();
    expect(option(/Release checklist/)).toBeTruthy();
    expect(option(/Design sync/)).toBeTruthy();
    expect(option(/ENG-Engineering/)).toBeTruthy();
    expect(option(/New ticket/)).toBeTruthy();
  });

  it("filters actions as the user types and fetches matching hits from the server", async () => {
    renderCenter();
    await openWithHits();

    fireEvent.change(searchBox(), { target: { value: "wiki" } });
    expect(screen.queryByRole("option", { name: /New ticket/ })).toBeNull();
    expect(option(/Go to wiki/)).toBeTruthy();

    await waitFor(() => expect(paletteSearchAction).toHaveBeenCalledWith({ ws: "acme", q: "wiki" }));
    await waitFor(() => expect(screen.queryByRole("option", { name: /Fix login redirect/ })).toBeNull());
    expect(option(/Go to wiki/)).toBeTruthy();
  });

  it("filters the project list by key or name", async () => {
    renderCenter();
    await openWithHits();

    fireEvent.change(searchBox(), { target: { value: "OPS" } });
    expect(option(/OPS-Operations/)).toBeTruthy();
    expect(screen.queryByRole("option", { name: /ENG-Engineering/ })).toBeNull();

    fireEvent.change(searchBox(), { target: { value: "Engineering" } });
    expect(option(/ENG-Engineering/)).toBeTruthy();
    expect(screen.queryByRole("option", { name: /OPS-Operations/ })).toBeNull();
  });

  it("shows a no-results message when neither hits nor actions match", async () => {
    renderCenter();
    await openWithHits();

    fireEvent.change(searchBox(), { target: { value: "zzzz" } });
    await waitFor(() => expect(screen.getByText(en.shell.noResults.replace("{query}", "zzzz"))).toBeTruthy());
    expect(screen.queryAllByRole("option")).toHaveLength(0);
  });

  it("does not show an empty Projects heading when no project matches", async () => {
    renderCenter();
    await openWithHits();

    fireEvent.change(searchBox(), { target: { value: "zzzz" } });
    await waitFor(() => expect(screen.getByText(en.shell.noResults.replace("{query}", "zzzz"))).toBeTruthy());
    expect(screen.queryByText(en.shell.projects)).toBeNull();
  });

  it("surfaces a failed search with a retry button that recovers", async () => {
    paletteSearchAction.mockResolvedValueOnce({ ok: false, error: { code: "upstream", message: "Search unavailable" } });
    renderCenter();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });

    expect((await screen.findByRole("alert")).textContent).toBe("Search unavailable");
    fireEvent.click(screen.getByRole("button", { name: en.common.retry }));
    await waitFor(() => expect(option(/Fix login redirect/)).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a generic error when the search action throws", async () => {
    paletteSearchAction.mockRejectedValueOnce(new Error("network down"));
    renderCenter();
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });

    expect((await screen.findByRole("alert")).textContent).toBe(en.errors.unexpected);
    expect(paletteSearchAction).toHaveBeenCalledWith({ ws: "acme", q: "" });
  });

  it("does not offer projects or tickets the server withholds as restricted", async () => {
    paletteSearchAction.mockResolvedValue({
      ok: true,
      data: { ...BASE, projects: [ENG_PROJECT], ...HITS },
    });
    renderCenter();
    await openWithHits();

    expect(option(/ENG-Engineering/)).toBeTruthy();
    expect(screen.queryByRole("option", { name: /SEC-/ })).toBeNull();
    expect(screen.queryByText(/Secret roadmap/)).toBeNull();
  });

  it("localizes the search box, group headings and actions in Japanese", async () => {
    renderCenter("acme", "ja");
    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByText(TICKET.title);

    expect(screen.getByPlaceholderText(ja.shell.searchOrJump)).toBeTruthy();
    expect(screen.getByText(ja.shell.tickets)).toBeTruthy();
    expect(screen.getByText(ja.shell.pages)).toBeTruthy();
    expect(screen.getByText(ja.nav.meetings)).toBeTruthy();
    expect(screen.getByText(ja.shell.projects)).toBeTruthy();
    expect(screen.getByText(ja.shell.actions)).toBeTruthy();
    expect(screen.getByRole("option", { name: new RegExp(ja.shell.newTicket) })).toBeTruthy();
  });
});

describe("command palette selection and shortcuts", () => {
  it("navigates to a ticket and closes the palette on selection", async () => {
    renderCenter();
    await openWithHits();

    fireEvent.click(option(/Fix login redirect/));
    expect(push).toHaveBeenCalledWith("/w/acme/tickets/ENG-42");
    expect(screen.queryByRole("dialog", { name: en.common.commandPalette })).toBeNull();
  });

  it("navigates to a wiki page, a meeting and a project board on selection", async () => {
    renderCenter();
    await openWithHits();

    fireEvent.click(option(/Release checklist/));
    expect(push).toHaveBeenCalledWith("/w/acme/wiki/DOCS/pg-1");

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("option", { name: /Design sync/ });
    fireEvent.click(option(/Design sync/));
    expect(push).toHaveBeenCalledWith("/w/acme/meetings/m-1");

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("option", { name: /OPS-Operations/ });
    fireEvent.click(option(/OPS-Operations/));
    expect(push).toHaveBeenCalledWith("/w/acme/p/OPS/board");
    expect(screen.queryByRole("dialog", { name: en.common.commandPalette })).toBeNull();
  });

  it("runs a navigation action and the create-ticket action", async () => {
    renderCenter();
    await openWithHits();

    fireEvent.click(option(/Go to wiki/));
    expect(push).toHaveBeenCalledWith("/w/acme/wiki");

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    await screen.findByRole("option", { name: /New ticket/ });
    fireEvent.click(option(/New ticket/));
    expect(screen.queryByRole("dialog", { name: en.common.commandPalette })).toBeNull();
    expect((await screen.findByRole("dialog", { name: "Create ticket dialog" })).textContent).toContain("Project: ENG");
  });

  it("opens the create dialog with the C shortcut and from the top-bar event", async () => {
    renderCenter();
    fireEvent.keyDown(document.body, { key: "c" });
    expect((await screen.findByRole("dialog", { name: "Create ticket dialog" })).textContent).toContain("Project: ENG");

    fireEvent.click(screen.getByRole("button", { name: "Close create" }));
    act(() => openCreate());
    expect(await screen.findByRole("dialog", { name: "Create ticket dialog" })).toBeTruthy();
  });

  it("uses G chords inside the current project", async () => {
    currentPath.value = "/w/acme/p/OPS/board";
    renderCenter();
    await openWithHits();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.keyDown(document.body, { key: "g" });
    fireEvent.keyDown(document.body, { key: "i" });
    expect(push).toHaveBeenCalledWith("/w/acme/p/OPS/tickets");
  });

  it("uses G chords to workspace destinations and the first project", async () => {
    currentPath.value = "/w/acme";
    renderCenter();
    await openWithHits();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.keyDown(document.body, { key: "g" });
    fireEvent.keyDown(document.body, { key: "b" });
    expect(push).toHaveBeenCalledWith("/w/acme/p/ENG/board");

    fireEvent.keyDown(document.body, { key: "g" });
    fireEvent.keyDown(document.body, { key: "w" });
    expect(push).toHaveBeenCalledWith("/w/acme/wiki");
  });

  it("opens the wiki editor with E, or requests editing on a ticket", () => {
    currentPath.value = "/w/acme/wiki/DOCS/pg-1";
    renderCenter();
    fireEvent.keyDown(document.body, { key: "e" });
    expect(push).toHaveBeenCalledWith("/w/acme/wiki/DOCS/pg-1/edit");

    cleanup();
    currentPath.value = "/w/acme/tickets/ENG-42";
    const onEdit = vi.fn();
    const off = onEditRequest(onEdit);
    push.mockClear();
    renderCenter();
    fireEvent.keyDown(document.body, { key: "E" });
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    off();
  });
});
