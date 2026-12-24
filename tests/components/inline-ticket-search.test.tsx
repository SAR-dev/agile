// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InlineTicketSearch } from "@/components/tickets/inline-ticket-search";
import type { LinkableTicket } from "@/lib/tickets/types";
import en from "@/messages/en.json";

const search = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/tickets", () => ({ searchLinkableTicketsAction: search }));

function ticket(number: number, title: string): LinkableTicket {
  return {
    id: `id-${number}`,
    projectKey: "ENG",
    number,
    title,
    status: "todo",
    statusName: "To do",
    category: "todo",
    type: "task",
    typeName: "Task",
    typeColor: "#000000",
  };
}

const withIntl = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

beforeEach(() => search.mockReset());
afterEach(cleanup);

describe("InlineTicketSearch", () => {
  it("does not flash the empty message before the first response", async () => {
    search.mockResolvedValue({ ok: true, data: [ticket(1, "Alpha")] });
    render(withIntl(<InlineTicketSearch workspaceId="w1" onPick={() => undefined} />));
    expect(screen.queryByText(en.editor.ticketNoResults)).toBeNull();
    expect(await screen.findByRole("option", { name: /Alpha/ })).toBeTruthy();
  });

  it("shows the empty message once a search comes back with nothing", async () => {
    search.mockResolvedValue({ ok: true, data: [] });
    render(withIntl(<InlineTicketSearch workspaceId="w1" onPick={() => undefined} />));
    expect(await screen.findByText(en.editor.ticketNoResults)).toBeTruthy();
  });

  it("holds the first search back while disabled and says nothing, then searches once enabled", async () => {
    search.mockResolvedValue({ ok: true, data: [ticket(1, "Alpha")] });
    const view = render(withIntl(<InlineTicketSearch workspaceId="w1" enabled={false} onPick={() => undefined} />));
    // Give a wrongly started debounce time to fire.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(search).not.toHaveBeenCalled();
    expect(screen.queryByText(en.editor.ticketNoResults)).toBeNull();
    expect(screen.queryByText(en.editor.ticketSearchLoading)).toBeNull();

    view.rerender(withIntl(<InlineTicketSearch workspaceId="w1" enabled onPick={() => undefined} />));
    expect(await screen.findByRole("option", { name: /Alpha/ })).toBeTruthy();
    expect(search).toHaveBeenCalledTimes(1);
  });

  it("does not leave a spinner behind when it is disabled mid-request", async () => {
    let resolve: (value: unknown) => void = () => undefined;
    search.mockReturnValue(new Promise((done) => (resolve = done)));
    const view = render(withIntl(<InlineTicketSearch workspaceId="w1" onPick={() => undefined} />));
    expect(screen.getByText(en.editor.ticketSearchLoading)).toBeTruthy();
    view.rerender(withIntl(<InlineTicketSearch workspaceId="w1" enabled={false} onPick={() => undefined} />));
    resolve({ ok: true, data: [ticket(1, "Late")] });
    await waitFor(() => expect(screen.queryByText(en.editor.ticketSearchLoading)).toBeNull());
    // The late answer is dropped, not shown as a stale list.
    expect(screen.queryByRole("option", { name: /Late/ })).toBeNull();
  });

  it("hides excluded tickets and picks the one that is clicked", async () => {
    search.mockResolvedValue({ ok: true, data: [ticket(1, "Already linked"), ticket(2, "Free")] });
    const onPick = vi.fn();
    render(withIntl(<InlineTicketSearch workspaceId="w1" onPick={onPick} exclude={(candidate) => candidate.id === "id-1"} />));
    fireEvent.click(await screen.findByRole("option", { name: /Free/ }));
    expect(screen.queryByRole("option", { name: /Already linked/ })).toBeNull();
    await waitFor(() => expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: "id-2" })));
  });
});
