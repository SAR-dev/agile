// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LinkTicketForm } from "@/components/tickets/link-ticket-form";
import type { LinkableTicket } from "@/lib/tickets/types";
import en from "@/messages/en.json";

afterEach(cleanup);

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

/** Results are collapsed until the search is in use, so focus the field after mounting. */
const renderFocused = (node: React.ReactNode) => {
  const view = render(node);
  fireEvent.focus(screen.getByLabelText(en.tickets.searchTickets));
  return view;
};

describe("LinkTicketForm", () => {
  it("says nothing about empty results until the first search has answered", async () => {
    let resolve: (value: LinkableTicket[]) => void = () => undefined;
    const searchTickets = vi.fn(() => new Promise<LinkableTicket[]>((done) => (resolve = done)));
    renderFocused(withIntl(<LinkTicketForm searchTickets={searchTickets} />));
    expect(screen.queryByText(en.tickets.noTicketsFound)).toBeNull();
    await waitFor(() => expect(searchTickets).toHaveBeenCalled());
    resolve([ticket(1, "Alpha")]);
    expect(await screen.findByRole("option", { name: /Alpha/ })).toBeTruthy();
  });

  it("holds the first search back until it is enabled", async () => {
    const searchTickets = vi.fn(async () => [ticket(1, "Alpha")]);
    const { rerender } = renderFocused(withIntl(<LinkTicketForm enabled={false} searchTickets={searchTickets} />));
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(searchTickets).not.toHaveBeenCalled();
    rerender(withIntl(<LinkTicketForm enabled searchTickets={searchTickets} />));
    fireEvent.focus(screen.getByLabelText(en.tickets.searchTickets));
    expect(await screen.findByRole("option", { name: /Alpha/ })).toBeTruthy();
    expect(searchTickets).toHaveBeenCalledTimes(1);
  });

  it("keeps only options inside the listbox", async () => {
    renderFocused(withIntl(<LinkTicketForm searchTickets={async () => [ticket(1, "Alpha"), ticket(2, "Beta")]} />));
    await screen.findAllByRole("option");
    const list = screen.getByRole("listbox");
    expect(Array.from(list.children).every((child) => child.getAttribute("role") === "option")).toBe(true);
  });

  it("hides excluded tickets, such as the ticket itself", async () => {
    renderFocused(
      withIntl(
        <LinkTicketForm
          exclude={(candidate) => candidate.id === "id-1"}
          searchTickets={async () => [ticket(1, "Self"), ticket(2, "Other")]}
        />,
      ),
    );
    expect(await screen.findByRole("option", { name: /Other/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Self/ })).toBeNull();
  });

  it("keeps the chosen ticket when a later search does not return it", async () => {
    const searchTickets = vi.fn(async (query: string) => (query ? [ticket(2, "Beta")] : [ticket(1, "Alpha")]));
    renderFocused(withIntl(<LinkTicketForm searchTickets={searchTickets} />));
    fireEvent.click(await screen.findByRole("option", { name: /Alpha/ }));
    fireEvent.change(screen.getByLabelText(en.tickets.searchTickets), { target: { value: "beta" } });
    await screen.findByRole("option", { name: /Beta/ });
    const alpha = screen.getByRole("option", { name: /Alpha/ });
    expect(alpha.getAttribute("aria-selected")).toBe("true");
    expect((screen.getByRole("button", { name: en.tickets.linkTicket }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("moves the active option with the arrow keys and picks it with Enter", async () => {
    renderFocused(withIntl(<LinkTicketForm searchTickets={async () => [ticket(1, "Alpha"), ticket(2, "Beta")]} />));
    await screen.findAllByRole("option");
    const input = screen.getByLabelText(en.tickets.searchTickets);
    const options = () => screen.getAllByRole("option");
    input.focus();
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(options()[1]?.getAttribute("data-active")).toBe("true");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(options()[0]?.getAttribute("data-active")).toBe("true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(options()[0]?.getAttribute("aria-selected")).toBe("true");
    // Focus never leaves the field: the active option is announced, not focused.
    expect(document.activeElement).toBe(input);
  });

  it("links the chosen ticket with the default relation and reports done", async () => {
    const onLink = vi.fn(async () => true);
    const onDone = vi.fn();
    renderFocused(withIntl(<LinkTicketForm searchTickets={async () => [ticket(1, "Alpha")]} onLink={onLink} onDone={onDone} />));
    fireEvent.click(await screen.findByRole("option", { name: /Alpha/ }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.linkTicket }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onLink).toHaveBeenCalledWith(expect.objectContaining({ id: "id-1" }), "relates to");
  });

  it("stays open with the choice intact when linking fails", async () => {
    const onDone = vi.fn();
    renderFocused(withIntl(<LinkTicketForm searchTickets={async () => [ticket(1, "Alpha")]} onLink={async () => false} onDone={onDone} />));
    fireEvent.click(await screen.findByRole("option", { name: /Alpha/ }));
    fireEvent.click(screen.getByRole("button", { name: en.tickets.linkTicket }));
    await waitFor(() => expect((screen.getByRole("button", { name: en.tickets.linkTicket }) as HTMLButtonElement).disabled).toBe(false));
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("option", { name: /Alpha/ }).getAttribute("aria-selected")).toBe("true");
  });
});
