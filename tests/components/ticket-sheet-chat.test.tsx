// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { TicketViewData } from "@/lib/tickets/view-data";
import en from "@/messages/en.json";

const latest = vi.fn(async (_input: unknown) => ({ ok: true, data: null }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/actions/tickets", () => ({
  getTicketViewAction: vi.fn(async () => ({
    ok: true,
    data: {
      ws: "demo",
      ticket: { id: "t1", title: "Login fails" },
      chat: { projectId: "p1", projectKey: "ENG" },
    } as unknown as TicketViewData,
  })),
}));
vi.mock("@/components/tickets/ticket-view", () => ({ TicketView: () => <div>Full ticket body</div> }));
vi.mock("@/components/shell/workspace-shell", () => ({
  useShellDock: () => ({ available: true, ticketDocked: true }),
  ShellDock: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/app/actions/project-chat", () => ({
  latestSubjectChatAction: (input: unknown) => latest(input),
  subjectContextAction: vi.fn(async () => ({
    ok: true,
    data: {
      items: [
        { kind: "ticket", id: "t1", label: "ENG-1", detail: "Login fails", path: "tickets/ENG-1" },
        { kind: "ticket", id: "t2", label: "ENG-2", detail: "Child", path: "tickets/ENG-2" },
      ],
      cut: [],
      commentsCut: false,
    },
  })),
  removeChatSubjectAction: vi.fn(async () => ({ ok: true, data: null })),
}));

import { getTicketViewAction } from "@/app/actions/tickets";
import { TicketSheet } from "@/components/tickets/ticket-sheet";

afterEach(() => cleanup());

describe("Ask AI in the ticket side panel", () => {
  it("opens a chat about the ticket, lists its context and removes it", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <TicketSheet workspaceId="ws-1" ticketKey="ENG-1" open onOpenChange={vi.fn()} />
      </NextIntlClientProvider>,
    );
    expect(getTicketViewAction).toHaveBeenCalledWith({ workspaceId: "ws-1", key: "ENG-1", mode: "panel" });
    fireEvent.click(await screen.findByRole("button", { name: en.projectChat.askAi }));
    expect(latest).toHaveBeenCalledWith({ ws: "demo", projectKey: "ENG", subject: { kind: "ticket", id: "t1" } });

    fireEvent.click(await screen.findByRole("button", { name: "ENG-1 + 1 ticket" }));
    expect(screen.getByRole("link", { name: "ENG-2" }).getAttribute("href")).toBe("/w/demo/tickets/ENG-2");
    // The ticket stays mounted beside the chat.
    expect(screen.getByText("Full ticket body")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: en.projectChat.context.remove }));
    expect(screen.queryByRole("button", { name: "ENG-1 + 1 ticket" })).toBeNull();
    expect(screen.getByRole("button", { name: en.projectChat.context.newChat })).toBeTruthy();
  });
});
