// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import en from "@/messages/en.json";

const route = vi.hoisted(() => ({ path: "" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => route.path,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/actions/notifications", () => ({
  notificationBellAction: vi.fn().mockResolvedValue({ ok: false }),
  notificationCountsAction: vi.fn().mockResolvedValue({ ok: false }),
}));
vi.mock("@/app/actions/project-nav", () => ({
  myWorkspacesAction: vi.fn().mockResolvedValue({ ok: false }),
  homeNavAction: vi.fn().mockResolvedValue({ ok: false }),
  projectNavAction: vi.fn().mockResolvedValue({ ok: false }),
  starredNavAction: vi.fn().mockResolvedValue({
    ok: true,
    data: {
      items: [{ id: "space:other", label: "Starred space", href: "/w/acme/wiki/OTHER", kind: "space" }],
      projects: [{ projectId: "p1", projectKey: "ENG", iconKey: null, name: "Engineering", starred: true }],
      icons: [],
      names: { ENG: "Engineering" },
    },
  }),
}));

afterEach(() => cleanup());

const workspace = { id: "w1", slug: "acme", name: "Acme", initials: "A", iconKey: null, role: "member" as const, aiChat: false };

async function renderAt(path: string) {
  route.path = path;
  const view = render(
    <NextIntlClientProvider locale="en" messages={en}>
      <WorkspaceShell workspace={workspace} user={{ id: "u1", name: "Alice" }} spaceProjects={{ DOCS: "ENG" }}>
        <span>page</span>
      </WorkspaceShell>
    </NextIntlClientProvider>,
  );
  // The project list arrives after first paint; the rail then lists the project.
  await waitFor(() => {
    if (path.includes("/DOCS")) expect(screen.getByRole("link", { name: "Engineering" })).toBeTruthy();
    else expect(view.container.querySelector("#sidebar-primary-nav")?.textContent).toContain("All spaces");
  });
  return view;
}

const sidebar = () => within(document.querySelector("#sidebar-primary-nav") as HTMLElement);
const allSpacesButton = () => document.querySelector('header a[href="/w/acme/wiki"]');

describe("WorkspaceShell on wiki spaces", () => {
  it("shows the linked project's sidebar with Docs active", async () => {
    const { container } = await renderAt("/w/acme/wiki/DOCS/some-page");
    expect(sidebar().getByRole("link", { name: "Docs" }).getAttribute("aria-current")).toBe("page");
    expect(sidebar().getByRole("link", { name: "Board" }).getAttribute("href")).toBe("/w/acme/p/ENG/board");
    expect(sidebar().queryByRole("link", { name: "Starred space" })).toBeNull();
    expect(sidebar().queryByText("Starred")).toBeNull();
    expect(container.querySelector('a[href="/w/acme/projects"]')?.getAttribute("aria-current")).toBeNull();
    expect(container.querySelector('a[href="/w/acme/p/ENG/board"]')?.getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Wiki" }).getAttribute("aria-current")).toBeNull();
    expect(allSpacesButton()).not.toBeNull();
  });

  it("keeps the Wiki sidebar for any other space", async () => {
    await renderAt("/w/acme/wiki/OTHER");
    expect(sidebar().queryByRole("link", { name: "Board" })).toBeNull();
    expect(sidebar().getByRole("link", { name: "All spaces" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Wiki" }).getAttribute("aria-current")).toBe("page");
    expect(allSpacesButton()).toBeNull();
  });

  it("keeps Documentation out of the rail and wiki sidebar; the account sidebar carries it", async () => {
    await renderAt("/w/acme/wiki");
    expect(screen.queryByRole("link", { name: "Docs" })).toBeNull();
    expect(screen.getByRole("link", { name: "Alice" }).getAttribute("href")).toBe("/account/profile");
  });
});
