// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Section } from "@/app/showcase/section";
import { ShowcaseLayout } from "@/app/showcase/section-nav";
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
      <Section title="Issue card" group="issues">
        <p>issue body</p>
      </Section>
    </ShowcaseLayout>
  );
}

describe("showcase side nav groups and search", () => {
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
    expect(headings).toEqual(["Foundations", "Issues", "Wiki"]);
    const wiki = nav.querySelector("ul[aria-labelledby='showcase-nav-wiki']");
    expect([...(wiki?.querySelectorAll("a") ?? [])].map((a) => a.textContent)).toEqual(["Versions and diff", "Page tree"]);
  });

  it("search narrows the nav by section title, keeps the page content, and Escape clears it", async () => {
    const { container } = wrap(<Fixture />);
    await waitFor(() => expect(sideNav(container)).toBeTruthy());
    const input = screen.getAllByRole("searchbox", { name: "Search sections" })[0] as HTMLInputElement;

    fireEvent.change(input, { target: { value: "tree" } });
    expect(sideNav(container).textContent).toContain("Page tree");
    expect(sideNav(container).textContent).not.toContain("Buttons");
    expect(sideNav(container).textContent).not.toContain("Versions and diff");
    // The page itself is never filtered.
    expect(container.querySelectorAll("[data-showcase-section]")).toHaveLength(4);

    fireEvent.keyDown(input, { key: "Escape" });
    expect(input.value).toBe("");
    expect(sideNav(container).textContent).toContain("Buttons");
  });

  it("a group name matches all of its sections; no match shows a message", async () => {
    const { container } = wrap(<Fixture />);
    await waitFor(() => expect(sideNav(container)).toBeTruthy());
    const input = screen.getAllByRole("searchbox", { name: "Search sections" })[0] as HTMLInputElement;

    fireEvent.change(input, { target: { value: "wiki" } });
    expect(sideNav(container).querySelectorAll("a")).toHaveLength(2);

    fireEvent.change(input, { target: { value: "zzzz" } });
    expect(sideNav(container).querySelectorAll("a")).toHaveLength(0);
    expect(within(sideNav(container)).getByRole("status").textContent).toBe("No sections match.");
  });

  it("Enter jumps to the first match", async () => {
    const { container } = wrap(<Fixture />);
    await waitFor(() => expect(sideNav(container)).toBeTruthy());
    const input = screen.getAllByRole("searchbox", { name: "Search sections" })[0] as HTMLInputElement;
    fireEvent.change(input, { target: { value: "issue" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });

  it("page: no chip bar, nav is grouped, search finds a lazy-loaded section", async () => {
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

    const input = screen.getAllByRole("searchbox", { name: "Search sections" })[0] as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Versions and diff" } });
    expect(nav.textContent).toContain("Versions and diff");
    expect(nav.textContent).not.toContain("Buttons");
    // Every section stays on the page.
    expect(screen.getByRole("heading", { name: "Buttons", level: 2 })).toBeTruthy();
  }, 30_000);
});
