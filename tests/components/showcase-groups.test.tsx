// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GroupChips } from "@/app/showcase/group-chips";
import { type ShowcaseGroupChoice, ShowcaseGroupContext } from "@/app/showcase/groups";
import { Section } from "@/app/showcase/section";
import { Showcase } from "@/app/showcase/showcase-client";
import en from "@/messages/en.json";

// SiteNavbar renders LanguageSwitcher, which navigates through the app router.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
}));

afterEach(() => cleanup());

beforeAll(() => {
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

/** Stateful wrapper so a click updates the controlled chips; picks are recorded for assertions. */
function ChipHarness({ onPick }: { onPick: (next: ShowcaseGroupChoice) => void }) {
  const [value, setValue] = useState<ShowcaseGroupChoice>("all");
  return (
    <GroupChips
      value={value}
      onChange={(next) => {
        onPick(next);
        setValue(next);
      }}
    />
  );
}

describe("showcase group filter", () => {
  it("sections render for 'all' and their own group, nothing for another group", () => {
    const { container, unmount } = wrap(
      <ShowcaseGroupContext.Provider value="all">
        <Section title="Wiki one" group="wiki">
          <p>wiki body</p>
        </Section>
        <Section title="Issue one" group="issues">
          <p>issue body</p>
        </Section>
      </ShowcaseGroupContext.Provider>,
    );
    expect(container.querySelectorAll("[data-showcase-section]")).toHaveLength(2);
    unmount();

    const { container: wikiOnly } = wrap(
      <ShowcaseGroupContext.Provider value="wiki">
        <Section title="Wiki one" group="wiki">
          <p>wiki body</p>
        </Section>
        <Section title="Issue one" group="issues">
          <p>issue body</p>
        </Section>
      </ShowcaseGroupContext.Provider>,
    );
    const visible = wikiOnly.querySelectorAll("[data-showcase-section]");
    expect(visible).toHaveLength(1);
    expect(visible[0]?.querySelector("h2")?.textContent).toBe("Wiki one");
  });

  it("chip row lists All + every group, marks the active chip, and reports picks", () => {
    const picks: string[] = [];
    wrap(<ChipHarness onPick={(next) => picks.push(next)} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(10);
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Board & planning" }));
    expect(picks).toEqual(["board"]);
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Board & planning" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("page: default shows every section, picking a group scopes content and nav", async () => {
    const { container } = wrap(<Showcase signedIn={false} />);
    await waitFor(
      () => {
        expect(container.querySelectorAll("[data-showcase-section]").length).toBeGreaterThan(50);
      },
      { timeout: 10_000 },
    );

    // Scope to the chip bar: demo sections elsewhere on the page have their own "All" chips.
    const chips = within(screen.getByRole("group", { name: "Showcase groups" }));
    fireEvent.click(chips.getByRole("button", { name: "Wiki" }));

    await waitFor(
      () => {
        const sections = container.querySelectorAll("[data-showcase-section]");
        expect(sections.length).toBeGreaterThan(0);
        expect(sections.length).toBeLessThan(50);
        // Wiki sections only: a wiki heading survives, a foundations one does not.
        expect(screen.getByRole("heading", { name: "Versions and diff" })).toBeTruthy();
        expect(screen.queryByRole("heading", { name: "Buttons" })).toBeNull();
        // The DOM-discovered side nav is scoped to the same group.
        const nav = container.querySelector("aside nav");
        expect(nav?.textContent).toContain("Versions and diff");
        expect(nav?.textContent).not.toContain("Buttons");
      },
      { timeout: 10_000 },
    );

    fireEvent.click(chips.getByRole("button", { name: "All" }));
    await waitFor(
      () => {
        expect(container.querySelectorAll("[data-showcase-section]").length).toBeGreaterThan(50);
        expect(screen.queryByRole("heading", { name: "Buttons" })).toBeTruthy();
      },
      { timeout: 10_000 },
    );
  }, 30_000);
});
