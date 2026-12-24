// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import GenericShowcase from "@/app/showcase/generic-demos";
import { MeetingsShowcase } from "@/app/showcase/meetings-demos";
import SettingsShowcase from "@/app/showcase/settings-demos";
import { TicketsShowcaseExtra } from "@/app/showcase/tickets-demos-extra";
import WorkflowShowcase from "@/app/showcase/workflow-demos";
import en from "@/messages/en.json";

afterEach(() => cleanup());

beforeAll(() => {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  URL.createObjectURL = () => "blob:demo";
  URL.revokeObjectURL = () => {};
  globalThis.IntersectionObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
});

function wrap(node: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      {node}
    </NextIntlClientProvider>,
  );
}

describe("P2/P3 showcase demos", () => {
  it("ticket dev section: checks-failed detail drives the badge, pending clears it", async () => {
    const { TicketDevSection } = await import("@/components/tickets/ticket-dev-section");
    const base = {
      id: "l1",
      provider: "github",
      kind: "pr" as const,
      title: "Fix login redirect loop",
      url: null,
      state: "open" as const,
      ticketKey: "ENG-42",
      lastSeenAt: "2026-12-15T10:00:00.000Z",
      createdAt: "2026-12-15T10:00:00.000Z",
    };
    const failed = wrap(<TicketDevSection links={[{ ...base, detail: { checks: "failed" } }]} />);
    expect(screen.getByText("Checks failed")).toBeTruthy();
    failed.unmount();
    wrap(<TicketDevSection links={[{ ...base, detail: { checks: "pending" } }]} />);
    expect(screen.getByText("Open")).toBeTruthy();
    expect(screen.queryByText("Checks failed")).toBeNull();
  });

  it("calendar: toolbar filters, span chip, and the +N more popover", () => {
    const { container } = wrap(<WorkflowShowcase />);
    expect(screen.getByRole("button", { name: /previous month/i })).toBeTruthy();
    // Day with 3 tickets over maxChipsPerDay=2 exposes the overflow trigger.
    const overflow = screen.getByRole("button", { name: "1 more" });
    fireEvent.click(overflow);
    const popover = container.ownerDocument.querySelector("[data-slot='calendar-day-overflow-popover']");
    expect(popover?.textContent).toContain("Update onboarding copy");
    // Category filter: doing hides the todo-only span (ENG-44) overflow path.
    fireEvent.click(screen.getByRole("button", { name: "In progress" }));
    expect(screen.getByRole("button", { name: "In progress" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("meetings: create-ticket action flips to the created chip state", () => {
    wrap(<MeetingsShowcase />);
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
    expect(screen.getAllByText("Created").length).toBeGreaterThan(0);
    expect(screen.getByText("ENG-107")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create ticket" })).toBeNull();
    // The shared form is demoed directly now; the old mock create dialog is gone.
    expect(document.querySelector('[data-slot="meeting-form"]')).not.toBeNull();
  });

  it("git: timeline badges and integration settings render", () => {
    const { container } = wrap(<TicketsShowcaseExtra />);
    expect(container.querySelector("[data-slot='dev-activity-timeline']")).not.toBeNull();
    expect(screen.getAllByText("Checks failed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Merged").length).toBeGreaterThan(0);
    expect(container.querySelector("[data-slot='git-integration-settings']")).not.toBeNull();
    expect(screen.getByText(/Recent deliveries/)).toBeTruthy();
  });

  it("chat presets: picking Teams prefills its URL and swaps the payload preview", () => {
    wrap(<SettingsShowcase />);
    fireEvent.click(screen.getByRole("button", { name: /Microsoft Teams/ }));
    const input = screen.getByLabelText("Incoming webhook URL") as HTMLInputElement;
    expect(input.value).toContain("outlook.office.com/webhook/");
    expect(screen.getByText(/legacy connector webhooks/)).toBeTruthy();
    expect(screen.getAllByText(/ticket\.created/).length).toBeGreaterThan(0);
  });

  it("semantic search: terms are removable and the snippet highlights matches", () => {
    const { container } = wrap(<GenericShowcase />);
    expect(container.querySelector("[data-slot='search-result-snippet'] mark")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove login" }));
    expect(screen.queryByRole("button", { name: "Remove login" })).toBeNull();
    expect(screen.getByText("AI provider not configured")).toBeTruthy();
    expect(screen.getByText("Summarising results…")).toBeTruthy();
  });
});
