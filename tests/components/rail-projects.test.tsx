// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { railItems } from "@/components/shell/nav-items";
import { Rail } from "@/components/shell/rail";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/w/acme", useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => cleanup());

const items = railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, "home", false);

function show(props: Partial<React.ComponentProps<typeof Rail>>) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Rail workspaceName="Acme" workspaceInitials="AC" items={items} {...props} />
    </NextIntlClientProvider>,
  );
}

describe("rail project list", () => {
  it("says there are no projects once the empty list has loaded", () => {
    show({ projectsLoaded: true });
    expect(screen.getByText(en.nav.noProjects)).toBeTruthy();
  });

  it("stays quiet while the list is loading", () => {
    show({});
    expect(screen.queryByText(en.nav.noProjects)).toBeNull();
  });

  it("stays quiet when there is a project", () => {
    show({
      projectsLoaded: true,
      projects: [{ projectId: "1", projectKey: "AL", iconKey: null, name: "Alpha", href: "/w/acme/p/AL", active: false }],
    });
    expect(screen.queryByText(en.nav.noProjects)).toBeNull();
  });

  it("marks the rail compact only when asked, keeping project names accessible", () => {
    show({
      compact: true,
      projects: [{ projectId: "1", projectKey: "AL", iconKey: null, name: "Alpha", href: "/w/acme/p/AL", active: false }],
    });
    expect(screen.getByRole("navigation").getAttribute("data-rail")).toBe("compact");
    expect(screen.getByRole("link", { name: "Alpha" })).toBeTruthy();
  });

  it("keeps Docs and Settings together at the foot", () => {
    expect(items.filter((item) => item.bottom).map((item) => item.id)).toEqual(["docs", "settings"]);
  });
});
