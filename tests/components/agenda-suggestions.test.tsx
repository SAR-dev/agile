// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";

const { addAgendaTopicsAction, refresh } = vi.hoisted(() => ({ addAgendaTopicsAction: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/actions/meetings", () => ({ addAgendaTopicsAction: (...args: unknown[]) => addAgendaTopicsAction(...args) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), warning: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { AgendaSuggestions } from "@/components/meetings/agenda-suggestions";

const topic = { number: 3, key: "ENG-3", title: "Fix login" };

function show(widerAudience: boolean) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AgendaSuggestions workspaceId="w" meetingId="m" suggestions={{ widerAudience, blocked: [topic], overdue: [], done: [] }} />
    </NextIntlClientProvider>,
  );
}

const addButton = () => screen.getByRole("button", { name: "Add to agenda", hidden: true });

describe("AgendaSuggestions", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("adds only what was ticked", async () => {
    addAgendaTopicsAction.mockResolvedValue({ ok: true, data: { added: 1, conflict: false } });
    show(false);
    expect(addButton().hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /Fix login/, hidden: true }));
    await act(async () => fireEvent.click(addButton()));
    expect(addAgendaTopicsAction).toHaveBeenCalledWith({ workspaceId: "w", meetingId: "m", ticketNumbers: [3], confirmedAudience: false });
    expect(refresh).toHaveBeenCalled();
  });

  it("warns before adding titles from a restricted project", async () => {
    addAgendaTopicsAction.mockResolvedValue({ ok: true, data: { added: 1, conflict: false } });
    show(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /Fix login/, hidden: true }));
    fireEvent.click(addButton());
    expect(addAgendaTopicsAction).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Add anyway" })));
    expect(addAgendaTopicsAction).toHaveBeenCalledWith(expect.objectContaining({ confirmedAudience: true }));
  });
});
