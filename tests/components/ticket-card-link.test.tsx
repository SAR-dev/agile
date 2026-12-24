// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TicketCard } from "@/components/tickets/ticket-card";
import en from "@/messages/en.json";

afterEach(() => cleanup());

function renderCard(onClick = vi.fn()) {
  render(
    <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets }}>
      <TicketCard
        projectKey="ENG"
        number={42}
        title="Fix login redirect"
        type="bug"
        priority="high"
        href="/w/demo/tickets/ENG-42"
        onClick={onClick}
      />
    </NextIntlClientProvider>,
  );
  return screen.getByRole("link", { name: /Fix login redirect/ });
}

describe("TicketCard link click logic", () => {
  it("renders a real link to the full ticket page", () => {
    const link = renderCard();
    expect(link.getAttribute("href")).toBe("/w/demo/tickets/ENG-42");
  });

  it("plain primary click is intercepted and reports the opener element", () => {
    let opener: HTMLElement | null = null;
    const onClick = vi.fn((event: React.MouseEvent<HTMLElement>) => {
      opener = event.currentTarget;
    });
    const link = renderCard(onClick);
    const notPrevented = fireEvent.click(link, { button: 0 });
    expect(notPrevented).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(opener).toBe(link);
  });

  it.each([
    ["metaKey", { button: 0, metaKey: true }],
    ["ctrlKey", { button: 0, ctrlKey: true }],
    ["shiftKey", { button: 0, shiftKey: true }],
    ["altKey", { button: 0, altKey: true }],
    ["middle button", { button: 1 }],
  ])("%s click is not intercepted (new-tab behaviour kept)", (_name, init) => {
    const onClick = vi.fn();
    const link = renderCard(onClick);
    const notPrevented = fireEvent.click(link, init);
    expect(notPrevented).toBe(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("without href it stays a button (showcase compatibility)", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ tickets: en.tickets }}>
        <TicketCard projectKey="ENG" number={42} title="Fix login redirect" type="bug" priority="high" />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("button", { name: /Fix login redirect/ })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Fix login redirect/ })).toBeNull();
  });
});
