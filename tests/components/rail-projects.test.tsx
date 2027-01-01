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
      projects: [{ projectId: "1", projectKey: "AL", iconKey: null, name: "Alpha", href: "/w/acme/p/AL", starred: true, active: false }],
    });
    expect(screen.queryByText(en.nav.noProjects)).toBeNull();
  });

  it("links to all projects when none is starred, even with one open", () => {
    const project = { projectId: "1", projectKey: "AL", iconKey: null, name: "Alpha", href: "/w/acme/p/AL", starred: false, active: true };
    show({ projectsLoaded: true, projects: [project] });
    const link = screen.getByRole("link", { name: en.nav.noStarredProjects });
    expect(link.getAttribute("href")).toBe("/w/acme/projects");
  });

  it("shows the no-starred message while loading, with a starred one, or with no projects", () => {
    const project = { projectId: "1", projectKey: "AL", iconKey: null, name: "Alpha", href: "/w/acme/p/AL", starred: false, active: false };
    const message = en.nav.noStarredProjects;
    show({ projects: [project] });
    show({ projectsLoaded: true, projects: [{ ...project, starred: true }] });
    show({ projectsLoaded: true });
    expect(screen.queryByText(message)).toBeNull();
  });

  it("starts compact by default, keeping project names accessible", () => {
    show({
      projects: [{ projectId: "1", projectKey: "AL", iconKey: null, name: "Alpha", href: "/w/acme/p/AL", starred: true, active: false }],
    });
    expect(screen.getByRole("navigation").getAttribute("data-rail")).toBe("compact");
    expect(screen.getByRole("link", { name: "Alpha" })).toBeTruthy();
  });

  it("lists only starred projects and the one in the URL", () => {
    const project = (name: string, starred: boolean, active: boolean) => ({
      projectId: name,
      projectKey: name,
      iconKey: null,
      name,
      href: `/w/acme/p/${name}`,
      starred,
      active,
    });
    show({
      projectsLoaded: true,
      projects: [project("Starred", true, false), project("Current", false, true), project("Other", false, false)],
    });
    expect(screen.getByRole("link", { name: "Starred" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Current" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Other" })).toBeNull();
    expect(screen.queryByText(en.nav.noProjects)).toBeNull();
  });

  it("marks only the project, not Projects, from tablet width up", () => {
    const inProject = railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, "board", false);
    show({
      items: inProject,
      projects: [{ projectId: "1", projectKey: "AL", iconKey: null, name: "Alpha", href: "/w/acme/p/AL", starred: true, active: true }],
    });
    const all = screen.getByRole("link", { name: "projects" });
    expect(all.getAttribute("aria-current")).toBeNull();
    expect(all.className.split(" ")).toContain("max-md:bg-card");
    expect(all.className.split(" ")).not.toContain("bg-card");
    expect(screen.getByRole("link", { name: "Alpha" }).getAttribute("aria-current")).toBe("true");
  });

  it("keeps Projects marked when the current project is not listed", () => {
    show({ items: railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, "board", false) });
    expect(screen.getByRole("link", { name: "projects" }).getAttribute("aria-current")).toBe("page");
  });

  it("keeps Notes, Docs and Settings together at the foot", () => {
    expect(items.filter((item) => item.bottom).map((item) => item.id)).toEqual(["notes", "docs", "settings"]);
  });
});
