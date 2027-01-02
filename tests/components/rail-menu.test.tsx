// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { railItems } from "@/components/shell/nav-items";
import { Rail } from "@/components/shell/rail";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({
  useParams: () => ({ ws: "acme" }),
  usePathname: () => "/w/acme",
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(() => cleanup());

function show(section: "home" | "board" | "settings", aiChat = true) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Rail items={railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC", aiChat }, section, false)} />
    </NextIntlClientProvider>,
  );
}

describe("rail", () => {
  it("shows a labelled tile for every global option with no More menu", () => {
    show("home");
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "home",
      "projects",
      "wiki",
      "reports",
      "dayPlan",
      "aiChat",
      "meetings",
      "notes",
      "settings",
    ]);
    expect(screen.queryByRole("button", { name: en.nav.more })).toBeNull();
  });

  it("leaves the Projects rail entry inactive inside a project", () => {
    show("board");
    expect(screen.getByRole("link", { name: "projects" }).getAttribute("aria-current")).toBeNull();
  });

  it("highlights the active Settings tile", () => {
    show("settings");
    expect(screen.getByRole("link", { name: "settings" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "settings" }).className).toContain("bg-background");
  });

  it("offers AI chat as a tile only when enabled for the workspace", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail items={railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, "home", false)} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole("link", { name: "aiChat" })).toBeNull();
    cleanup();
    show("home", true);
    expect(screen.getByRole("link", { name: "aiChat" }).getAttribute("href")).toBe("/w/acme/chat");
  });

  it("shows starred projects under Starred with their full names and marks the active one", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail
          items={railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, "home", false)}
          projects={[
            { projectId: "p1", projectKey: "ENG", name: "Engineering", href: "/w/acme/p/ENG/board", active: true, iconKey: null },
            { projectId: "p2", projectKey: "OPS", name: "Operations", href: "/w/acme/p/OPS/board", iconKey: null },
          ]}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(en.nav.projects)).toBeTruthy();
    const eng = screen.getByRole("link", { name: "Engineering" });
    expect(eng.getAttribute("href")).toBe("/w/acme/p/ENG/board");
    expect(eng.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Operations" }).getAttribute("href")).toBe("/w/acme/p/OPS/board");
  });

  it("collapses to an icon strip while a panel is docked", () => {
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail items={railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, "home", false)} collapsed />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector("nav")?.className).toContain("w-[52px]");
    expect(screen.getByRole("link", { name: "home" }).querySelector("span")?.className).toContain("sr-only");
  });

  it("shows the account avatar when signed in, and nothing at the foot when not", () => {
    const { rerender, container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail
          items={railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, "home", false)}
          user={{ id: "u1", name: "Alice" }}
        />
      </NextIntlClientProvider>,
    );
    const account = screen.getByRole("link", { name: "Alice" });
    expect(account.getAttribute("href")).toBe("/account/profile");
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail items={[]} signedIn={false} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole("link", { name: "Alice" })).toBeNull();
    expect(container.querySelectorAll("nav a")).toHaveLength(0);
  });
});
