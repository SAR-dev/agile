// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/lib/action-result";
import type { TicketViewData } from "@/lib/tickets/view-data";
import en from "@/messages/en.json";

const getTicketViewAction = vi.fn();

vi.mock("@/app/actions/tickets", () => ({
  getTicketViewAction: (...args: unknown[]) => getTicketViewAction(...args),
}));
vi.mock("@/components/tickets/ticket-view", () => ({
  TicketView: () => <div>Full ticket body</div>,
}));
vi.mock("@/components/shell/workspace-shell", () => ({
  useShellDock: () => ({ available: true, ticketDocked: true }),
  ShellDock: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { TicketSheet } from "@/components/tickets/ticket-sheet";

function renderSheet() {
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets, common: en.common }}>
      <TicketSheet workspaceId="ws-1" ticketKey="ENG-999" open onOpenChange={vi.fn()} />
    </NextIntlClientProvider>,
  );
}

const viewData = { ws: "demo", ticket: { key: "ENG-999", title: "Recovered ticket" } } as unknown as TicketViewData;

beforeEach(() => {
  getTicketViewAction.mockReset();
});
afterEach(() => cleanup());

describe("TicketSheet error states", () => {
  it("not-found shows the unavailable message with Close and no Retry", async () => {
    getTicketViewAction.mockResolvedValue({
      ok: false,
      error: { code: "not_found", message: "Ticket not found" },
    } satisfies ActionResult<TicketViewData>);
    renderSheet();
    expect(await screen.findByText(en.tickets.ticketUnavailable)).toBeTruthy();
    // no retry button for a permanently unavailable ticket
    expect(screen.queryByRole("button", { name: en.tickets.tryAgain })).toBeNull();
    // The sheet's own X plus the explicit Close button both dismiss.
    expect(screen.getAllByRole("button", { name: en.common.close }).length).toBeGreaterThan(0);
    expect(getTicketViewAction).toHaveBeenCalledTimes(1);
  });

  it("forbidden is treated as unavailable (no retry)", async () => {
    getTicketViewAction.mockResolvedValue({
      ok: false,
      error: { code: "forbidden", message: "Forbidden" },
    } satisfies ActionResult<TicketViewData>);
    renderSheet();
    expect(await screen.findByText(en.tickets.ticketUnavailable)).toBeTruthy();
    expect(screen.queryByRole("button", { name: en.tickets.tryAgain })).toBeNull();
  });

  it("retryable failure shows the load-failed message and Retry recovers", async () => {
    getTicketViewAction
      .mockResolvedValueOnce({ ok: false, error: { code: "upstream", message: "boom" } } satisfies ActionResult<TicketViewData>)
      .mockResolvedValueOnce({ ok: true, data: viewData } satisfies ActionResult<TicketViewData>);
    renderSheet();
    expect(await screen.findByText(en.tickets.ticketLoadFailed)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: en.tickets.tryAgain }));
    });
    expect(await screen.findByText("Full ticket body")).toBeTruthy();
    expect(getTicketViewAction).toHaveBeenCalledTimes(2);
    // The header offers the full page in a new tab once the ticket is loaded.
    const open = screen.getByRole("link", { name: "Open ENG-999: Recovered ticket" });
    expect(open.getAttribute("href")).toBe("/w/demo/tickets/ENG-999");
    expect(open.getAttribute("target")).toBe("_blank");
  });
});
