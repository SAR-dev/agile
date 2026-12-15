// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import GenericShowcase from "@/app/showcase/generic-demos";
import { IssuesShowcaseExtra } from "@/app/showcase/issues-demos-extra";
import { MeetingsShowcase } from "@/app/showcase/meetings-demos";
import SettingsShowcase from "@/app/showcase/settings-demos";
import SharedUiShowcase2 from "@/app/showcase/shared-ui-demos-2";
import { WikiDemosExtra } from "@/app/showcase/wiki-demos-extra";
import en from "@/messages/en.json";

vi.mock("mermaid", () => ({
  default: {
    initialize: () => {},
    render: async (_id: string, source: string) => {
      if (source.includes("Broken")) throw new Error("Parse error on line 2");
      return { svg: '<svg viewBox="0 0 10 10"><path d="M0 0L10 10" onclick="x()"/></svg>' };
    },
  },
}));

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
  it("issue dev section: checks-failed detail drives the badge, pending clears it", async () => {
    const { IssueDevSection } = await import("@/components/issues/issue-dev-section");
    const base = {
      id: "l1",
      provider: "github",
      kind: "pr" as const,
      title: "Fix login redirect loop",
      url: null,
      state: "open" as const,
      issueKey: "ENG-42",
      lastSeenAt: "2026-12-15T10:00:00.000Z",
      createdAt: "2026-12-15T10:00:00.000Z",
    };
    const failed = wrap(<IssueDevSection links={[{ ...base, detail: { checks: "failed" } }]} />);
    expect(screen.getByText("Checks failed")).toBeTruthy();
    failed.unmount();
    wrap(<IssueDevSection links={[{ ...base, detail: { checks: "pending" } }]} />);
    expect(screen.getByText("Open")).toBeTruthy();
    expect(screen.queryByText("Checks failed")).toBeNull();
  });

  it("calendar: toolbar filters, span chip, and the +N more popover", () => {
    const { container } = wrap(<SharedUiShowcase2 />);
    expect(screen.getByRole("button", { name: /previous month/i })).toBeTruthy();
    // Day with 3 issues over maxChipsPerDay=2 exposes the overflow trigger.
    const overflow = screen.getByRole("button", { name: "1 more" });
    fireEvent.click(overflow);
    const popover = container.ownerDocument.querySelector("[data-slot='calendar-day-overflow-popover']");
    expect(popover?.textContent).toContain("Update onboarding copy");
    // Category filter: doing hides the todo-only span (ENG-44) overflow path.
    fireEvent.click(screen.getByRole("button", { name: "In progress" }));
    expect(screen.getByRole("button", { name: "In progress" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("mermaid: valid source renders sanitized SVG, broken source shows the inline error", async () => {
    const { container } = wrap(<WikiDemosExtra />);
    await waitFor(() => expect(container.querySelectorAll("[data-slot='mermaid-block']")).toHaveLength(2));
    await waitFor(() => expect(container.querySelector("[data-slot='mermaid-block'] img")).not.toBeNull());
    // SVG-as-image: markup never enters the page DOM (no inline <path> element).
    expect(container.querySelector("[data-slot='mermaid-block'] svg")).toBeNull();
    await waitFor(() => expect(screen.getByText(/Parse error/)).toBeTruthy());
    expect(screen.getAllByText("Edit source").length).toBeGreaterThan(0);
  });

  it("meetings: create-issue action flips to the created chip state", () => {
    wrap(<MeetingsShowcase />);
    fireEvent.click(screen.getByRole("button", { name: "Create issue" }));
    expect(screen.getAllByText("Created").length).toBeGreaterThan(0);
    expect(screen.getByText("ENG-107")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create issue" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "New meeting" }));
    expect(screen.getByLabelText("Meeting title")).toBeTruthy();
  });

  it("git: timeline badges and integration settings render", () => {
    const { container } = wrap(<IssuesShowcaseExtra />);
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
    expect(screen.getAllByText(/issue\.created/).length).toBeGreaterThan(0);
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
