// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TicketHeader } from "@/components/tickets/ticket-header";
import type { TicketDetail } from "@/lib/tickets/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  clone: vi.fn(),
  archive: vi.fn(),
  update: vi.fn(),
  createBranch: vi.fn(),
  push: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: vi.fn() }) }));
vi.mock("@/app/actions/tickets", () => ({
  cloneTicketAction: (input: unknown) => mocks.clone(input),
  archiveTicketAction: (input: unknown) => mocks.archive(input),
  updateTicketAction: (input: unknown) => mocks.update(input),
}));
vi.mock("@/app/actions/integrations", () => ({
  createTicketBranchAction: (input: unknown) => mocks.createBranch(input),
}));
vi.mock("@/components/day-plan/day-plan-menu-items", () => ({ DayPlanMenuItems: () => null }));
vi.mock("@/components/tickets/move-ticket-dialog", () => ({
  MoveTicketDialog: ({ open }: { open: boolean }) => (open ? <div data-testid="move-dialog" /> : null),
}));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));

const ticket = (overrides: Record<string, unknown> = {}): TicketDetail =>
  ({
    id: "t1",
    type: "task",
    typeColor: "#2563eb",
    typeName: "Task",
    projectKey: "ENG",
    number: 7,
    title: "Ship the thing",
    blocked: false,
    parentKey: null,
    children: [],
    ...overrides,
  }) as unknown as TicketDetail;

const writeText = vi.fn(async () => undefined);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.clone.mockResolvedValue({ ok: true, data: { projectKey: "ENG", number: 8 } });
  mocks.archive.mockResolvedValue({ ok: true, data: {} });
  mocks.createBranch.mockResolvedValue({ ok: true, data: { branch: "ana/ENG-7-ship", existed: false } });
  Object.assign(navigator, { clipboard: { writeText } });
});

afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof TicketHeader>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, common: en.common, errors: en.errors }}>
      <TicketHeader
        ws="demo"
        workspaceId="w1"
        ticket={ticket()}
        ticketKey="ENG-7"
        watchControl={<span>Watch</span>}
        onSaveTitle={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );

const openMenu = (name: string) => fireEvent.pointerDown(screen.getByRole("button", { name }), { button: 0, ctrlKey: false });

describe("TicketHeader", () => {
  it("shows the key, type and title, with a parent trail for subtasks", async () => {
    ui({ ticket: ticket({ parentKey: "ENG-1" }) });
    expect(screen.getByRole("link", { name: "ENG-1" }).getAttribute("href")).toBe("/w/demo/tickets/ENG-1");
    expect(screen.getByText(/ENG-7/)).toBeTruthy();
    expect(screen.getByText("Ship the thing")).toBeTruthy();
  });

  it("changes the parent from the trail, for editors only", async () => {
    mocks.update.mockResolvedValue({ ok: true, data: {} });
    const parents = [1, 2].map((number) => ({ id: `p${number}`, projectKey: "ENG", number, title: `Epic ${number}` }));
    ui({ ticket: ticket({ parentKey: "ENG-1" }), parents });
    expect(screen.queryByRole("button", { name: en.tickets.changeParent })).toBeNull();
    cleanup();

    ui({ ticket: ticket({ parentKey: "ENG-1" }), parents, canEdit: true });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.changeParent }));
    fireEvent.click(await screen.findByRole("menuitemradio", { name: /Epic 2/ }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-7", parentId: "p2" }));
  });

  it("copies the ticket link and key", async () => {
    ui();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.copyTicketLink }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(window.location.href));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.linkCopied);
    fireEvent.click(screen.getByRole("button", { name: en.tickets.copyTicketKey }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("ENG-7"));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.ticketKeyCopied);
  });

  it("toasts copyFailed when the clipboard refuses", async () => {
    writeText.mockRejectedValueOnce(new Error("denied"));
    ui();
    fireEvent.click(screen.getByRole("button", { name: en.tickets.copyTicketLink }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(en.common.copyFailed));
  });

  it("runs custom actions from the menu", async () => {
    const onRun = vi.fn();
    ui({ customActions: [{ id: "r1", name: "Escalate" }], onRunCustomAction: onRun });
    openMenu(en.tickets.customActions);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Escalate" }));
    expect(onRun).toHaveBeenCalledWith("r1");
  });

  it("clones the ticket and navigates to the copy", async () => {
    ui();
    openMenu(en.tickets.moreTicketActions);
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.cloneTicket }));
    await waitFor(() => expect(mocks.clone).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-7" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.ticketCloned);
    expect(mocks.push).toHaveBeenCalledWith("/w/demo/tickets/ENG-8");
  });

  it("opens the move dialog from the menu", async () => {
    ui();
    openMenu(en.tickets.moreTicketActions);
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.moveToProject }));
    expect(await screen.findByTestId("move-dialog")).toBeTruthy();
  });

  it("archives after confirmation and returns to the project board", async () => {
    ui();
    openMenu(en.tickets.moreTicketActions);
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.archiveTicket }));
    fireEvent.click(await screen.findByRole("button", { name: en.tickets.archiveTicket }));
    await waitFor(() => expect(mocks.archive).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-7" }));
    expect(mocks.toastSuccess).toHaveBeenCalledWith(en.tickets.ticketArchived);
    expect(mocks.push).toHaveBeenCalledWith("/w/demo/p/ENG/tickets");
  });

  it("shows the children warning in the archive dialog", async () => {
    ui({ ticket: ticket({ children: [{ id: "c1" }] }) });
    openMenu(en.tickets.moreTicketActions);
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.archiveTicket }));
    expect(await screen.findByText(/1 child ticket:/)).toBeTruthy();
  });

  it("reports a failed clone", async () => {
    mocks.clone.mockResolvedValueOnce({ ok: false, error: { message: "Nope" } });
    ui();
    openMenu(en.tickets.moreTicketActions);
    fireEvent.click(await screen.findByRole("menuitem", { name: en.tickets.cloneTicket }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Nope"));
  });

  it("creates a branch in Git when a repository is mapped, keeping the copy command", async () => {
    ui({ branchCommand: "git checkout -b eng-7", gitBranchTargets: [{ id: "m1", label: "GitHub: x/y" }] });
    fireEvent.click(screen.getByRole("button", { name: en.tickets.createBranchInGit }));
    await waitFor(() => expect(mocks.createBranch).toHaveBeenCalledWith({ workspaceId: "w1", key: "ENG-7", mappingId: "m1" }));
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalled());
  });

  it("renders panel mode: copy-key hides into the menu and branch command shows", async () => {
    const slot = document.createElement("div");
    document.body.appendChild(slot);
    ui({ panel: true, actionsSlot: slot, branchCommand: "git checkout -b eng-7" });
    expect(screen.queryByRole("button", { name: en.tickets.copyTicketKey })).toBeNull();
    openMenu(en.tickets.moreTicketActions);
    expect(await screen.findByRole("menuitem", { name: en.tickets.copyTicketKey })).toBeTruthy();
    document.body.removeChild(slot);
  });
});
