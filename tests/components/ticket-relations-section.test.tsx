// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TicketRelationsSection } from "@/components/tickets/ticket-relations-section";
import type { TicketDetail } from "@/lib/tickets/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  link: vi.fn(),
  unlink: vi.fn(),
  search: vi.fn(),
  refresh: vi.fn(),
  push: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/app/actions/tickets", () => ({
  createTicketAction: (input: unknown) => mocks.create(input),
  createTicketLinkAction: (input: unknown) => mocks.link(input),
  removeTicketLinkAction: (input: unknown) => mocks.unlink(input),
  searchLinkableTicketsAction: (input: unknown) => mocks.search(input),
}));
vi.mock("@/components/tickets/ticket-refresh", () => ({ useTicketRefresh: () => mocks.refresh }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock("@/components/disclosure/collapsible-section", () => ({
  CollapsibleSection: ({
    title,
    children,
  }: {
    title: string;
    children: (open: boolean, adding: boolean, close: () => void) => React.ReactNode;
  }) => <section aria-label={title}>{children(true, true, vi.fn())}</section>,
}));
vi.mock("@/components/board/inline-create-row", () => ({
  InlineCreateRow: ({
    onCreate,
    onMoreOptions,
  }: {
    onCreate: (title: string) => Promise<boolean>;
    onMoreOptions: (title: string) => void;
  }) => (
    <div>
      <button
        type="button"
        onClick={() => void onCreate("Sub task").then((ok) => document.body.setAttribute("data-child-created", String(ok)))}
      >
        stub-create-child
      </button>
      <button type="button" onClick={() => onMoreOptions("Draft child")}>
        stub-more-options
      </button>
    </div>
  ),
}));
vi.mock("@/components/tickets/link-ticket-form", () => ({
  LinkTicketForm: ({
    searchTickets,
    onLink,
    exclude,
  }: {
    searchTickets: (term: string) => Promise<{ id: string; projectKey: string; number: number }[]>;
    onLink: (target: { id: string; projectKey: string; number: number }, relation: string) => Promise<boolean>;
    exclude: (candidate: { id: string }) => boolean;
  }) => (
    <div>
      <button
        type="button"
        onClick={() =>
          void searchTickets("eng").then((found) => document.body.setAttribute("data-search-order", found.map((item) => item.id).join(",")))
        }
      >
        stub-search
      </button>
      <span data-testid="exclude-self">{String(exclude({ id: "t1" }))}</span>
      <button type="button" onClick={() => void onLink({ id: "t9", projectKey: "ENG", number: 9 }, "blocks")}>
        stub-link
      </button>
    </div>
  ),
}));
vi.mock("@/components/tickets/create-ticket-dialog", () => ({
  CreateTicketDialog: ({ open, defaultTitle, defaultType }: { open: boolean; defaultTitle?: string; defaultType?: string }) =>
    open ? <div data-testid="create-dialog">{`${defaultType}:${defaultTitle}`}</div> : null,
}));

const child = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  projectKey: "ENG",
  number: Number(id.slice(1)),
  title: `Child ${id}`,
  status: "todo",
  statusName: "Todo",
  category: "todo",
  type: "task",
  typeName: "Task",
  typeColor: "#111111",
  ...overrides,
});

const linkedTicket = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  projectKey: "OPS",
  number: Number(id.slice(1)),
  title: `Linked ${id}`,
  status: "todo",
  statusName: "Todo",
  category: "doing",
  type: "bug",
  typeName: "Bug",
  typeColor: "#222222",
  ...overrides,
});

const ticket = (overrides: Record<string, unknown> = {}): TicketDetail =>
  ({
    id: "t1",
    projectKey: "ENG",
    number: 1,
    type: "story",
    typeParentRule: "subtask",
    parentKey: null,
    children: [],
    linked: [],
    ...overrides,
  }) as unknown as TicketDetail;

const ui = (props: Partial<React.ComponentProps<typeof TicketRelationsSection>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, errors: en.errors, common: en.common }}>
      <TicketRelationsSection ws="demo" workspaceId="w1" ticket={ticket()} {...props} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.create.mockResolvedValue({ ok: true, data: {} });
  mocks.link.mockResolvedValue({ ok: true, data: {} });
  mocks.unlink.mockResolvedValue({ ok: true, data: {} });
  mocks.search.mockResolvedValue({
    ok: true,
    data: [
      { id: "x1", projectKey: "OPS", number: 1 },
      { id: "x2", projectKey: "ENG", number: 2 },
    ],
  });
  document.body.removeAttribute("data-child-created");
  document.body.removeAttribute("data-search-order");
});

afterEach(() => cleanup());

describe("TicketRelationsSection", () => {
  it("shows the parent trail for a subtask, and a picker for editors", () => {
    ui({ ticket: ticket({ parentKey: "ENG-0", parentId: "p1" }), parent: { title: "Epic work" } });
    expect(screen.getByRole("link", { name: /Epic work/ }).getAttribute("href")).toBe("/w/demo/tickets/ENG-0");
    cleanup();

    ui({
      ticket: ticket({ parentKey: "ENG-0", parentId: "p1" }),
      parent: { title: "Epic work" },
      parents: [{ id: "p1", projectKey: "ENG", number: 0, title: "Epic work", type: "epic", typeColor: "#a855f7", typeName: "Epic" }],
      canEdit: true,
    });
    expect(screen.getByRole("button", { name: /^Parent:/i })).toBeTruthy();
  });

  it("lists children and opens one in the sheet", async () => {
    ui({ ticket: ticket({ children: [child("c2", { category: "done", statusName: "Done" })] }) });
    expect(await screen.findByText("Child c2")).toBeTruthy();
    fireEvent.click(screen.getByText("Child c2"));
    expect(mocks.push).toHaveBeenCalledWith("/w/demo/tickets/ENG-2");
  });

  it("creates a child and refreshes", async () => {
    ui();
    fireEvent.click(await screen.findByRole("button", { name: "stub-create-child" }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(1));
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: "w1", projectKey: "ENG", title: "Sub task", parentId: "t1", type: "subtask" }),
    );
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(document.body.getAttribute("data-child-created")).toBe("true");
  });

  it("reports a failed child creation and keeps the row", async () => {
    mocks.create.mockResolvedValueOnce({ ok: false, error: { message: "Nope" } });
    ui();
    fireEvent.click(await screen.findByRole("button", { name: "stub-create-child" }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Nope"));
    expect(document.body.getAttribute("data-child-created")).toBe("false");
  });

  it("opens the full create dialog from More options with the typed title", async () => {
    ui();
    fireEvent.click(await screen.findByRole("button", { name: "stub-more-options" }));
    expect(await screen.findByTestId("create-dialog")).toBeTruthy();
    expect(screen.getByTestId("create-dialog").textContent).toBe("subtask:Draft child");
  });

  it("groups linked tickets and removes a link", async () => {
    ui({
      ticket: ticket({
        linked: [
          { type: "blocks", ticket: linkedTicket("x9") },
          { type: "relates", ticket: linkedTicket("x8") },
        ],
      }),
    });
    expect(await screen.findByText("Linked x9")).toBeTruthy();
    expect(screen.getByText("Linked x8")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.removeLinkTo.replace("{key}", "OPS-9") }));
    await waitFor(() => expect(mocks.unlink).toHaveBeenCalledTimes(1));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.linkRemoved);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("searches linkable tickets current-project first", async () => {
    ui();
    fireEvent.click(await screen.findByRole("button", { name: "stub-search" }));
    await waitFor(() => expect(document.body.getAttribute("data-search-order")).toBe("x2,x1"));
    expect(screen.getByTestId("exclude-self").textContent).toBe("true");
  });

  it("links a ticket through the form callback", async () => {
    ui();
    fireEvent.click(await screen.findByRole("button", { name: "stub-link" }));
    await waitFor(() =>
      expect(mocks.link).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-1", targetKey: "ENG-9", relation: "blocks" }),
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.ticketsLinked);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});
