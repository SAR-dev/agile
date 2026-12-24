// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Section } from "@/app/showcase/section";
import { ShowcaseLayout } from "@/app/showcase/section-nav";
import { Showcase } from "@/app/showcase/showcase-client";
import en from "@/messages/en.json";

// SiteNavbar renders LanguageSwitcher, which navigates through the app router.
vi.mock("next/navigation", () => ({
  useParams: () => ({ ws: "demo" }),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/showcase",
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
  // cmdk (the watcher and label popovers) needs a ResizeObserver; jsdom has none.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = vi.fn();
});

function wrap(node: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      {node}
    </NextIntlClientProvider>,
  );
}

/** The desktop sidebar (`aside nav`); the mobile jump select is a separate element. */
const sideNav = (container: HTMLElement) => container.querySelector("aside nav") as HTMLElement;

function Fixture() {
  return (
    <ShowcaseLayout>
      <Section title="Buttons" group="foundations">
        <p>buttons body</p>
      </Section>
      <Section title="Versions and diff" group="wiki">
        <p>wiki body</p>
      </Section>
      <Section title="Page tree" group="wiki">
        <p>tree body</p>
      </Section>
      <Section title="Ticket card" group="tickets">
        <p>ticket body</p>
      </Section>
    </ShowcaseLayout>
  );
}

describe("showcase side nav groups", () => {
  it("renders every section and tags it with its group", () => {
    const { container } = wrap(<Fixture />);
    const sections = container.querySelectorAll("[data-showcase-section]");
    expect(sections).toHaveLength(4);
    expect(sections[1]?.getAttribute("data-showcase-group")).toBe("wiki");
  });

  it("lists sections under group headings in group order", async () => {
    const { container } = wrap(<Fixture />);
    await waitFor(() => expect(sideNav(container)).toBeTruthy());
    const nav = sideNav(container);
    const headings = [...nav.querySelectorAll("p")].map((p) => p.textContent);
    expect(headings).toEqual(["Foundations", "Tickets", "Wiki"]);
    const wiki = nav.querySelector("ul[aria-labelledby='showcase-nav-wiki']");
    expect([...(wiki?.querySelectorAll("a") ?? [])].map((a) => a.textContent)).toEqual(["Versions and diff", "Page tree"]);
  });

  it("page: no chip bar, nav is grouped, and it finds a lazy-loaded section", async () => {
    const { container } = wrap(<Showcase signedIn={false} />);
    await waitFor(
      () => {
        expect(container.querySelectorAll("[data-showcase-section]").length).toBeGreaterThan(50);
      },
      { timeout: 10_000 },
    );
    expect(screen.queryByRole("group", { name: "Showcase groups" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Buttons", level: 2 })).toBeTruthy();

    const nav = sideNav(container);
    expect(nav.textContent).toContain("Foundations");
    // Wiki demos mount later inside Suspense; the nav picks them up from the DOM.
    await waitFor(() => expect(nav.textContent).toContain("Versions and diff"), { timeout: 10_000 });
    expect(nav.textContent).toContain("Wiki");
  }, 30_000);
});
