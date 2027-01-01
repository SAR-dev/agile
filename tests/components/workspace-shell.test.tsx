// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceShell } from "@/components/shell/workspace-shell";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const route = vi.hoisted(() => ({ path: "/w/acme" }));

vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  usePathname: () => route.path,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/app/actions/notifications", () => ({
  notificationBellAction: vi.fn().mockResolvedValue({ ok: true, data: { unreadCount: 0, items: [], href: "/w/acme/notifications" } }),
  notificationCountsAction: vi.fn().mockResolvedValue({ ok: true, data: { unread: 0, mentions: 0, snoozed: 0 } }),
}));
vi.mock("@/app/actions/project-nav", () => ({
  homeNavAction: vi.fn().mockResolvedValue({ ok: true, data: {} }),
  projectNavAction: vi
    .fn()
    .mockResolvedValue({ ok: true, data: { canManageProject: false, triageEnabled: false, triageCount: 0, spaces: [] } }),
  starredNavAction: vi.fn().mockResolvedValue({
    ok: true,
    data: {
      items: [],
      icons: [],
      names: {},
      projects: [{ projectId: "p1", projectKey: "ENG", iconKey: null, name: "Engineering", starred: true }],
    },
  }),
}));

afterEach(() => {
  cleanup();
  route.path = "/w/acme";
});

describe("WorkspaceShell", () => {
  const workspace = { id: "w1", slug: "acme", name: "Acme", initials: "A", iconKey: null } as any;
  const user = { id: "u1", name: "Alice" };

  it("renders children", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ nav: en.nav, common: en.common }}>
        <WorkspaceShell workspace={workspace} user={user}>
          <span data-testid="child">hello</span>
        </WorkspaceShell>
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId("child")).toBeTruthy();
  });

  it("marks both Projects and the selected starred project active", async () => {
    route.path = "/w/acme/p/ENG/board";
    render(
      <NextIntlClientProvider locale="en" messages={{ nav: en.nav, common: en.common }}>
        <WorkspaceShell workspace={workspace} user={user}>
          <span>board</span>
        </WorkspaceShell>
      </NextIntlClientProvider>,
    );
    expect((await screen.findByRole("link", { name: "Projects" })).getAttribute("aria-current")).toBe("page");
    expect((await screen.findByRole("link", { name: "Engineering" })).getAttribute("aria-current")).toBe("page");
  });

  it("renders in Japanese", () => {
    render(
      <NextIntlClientProvider locale="ja" messages={{ nav: ja.nav, common: ja.common }}>
        <WorkspaceShell workspace={workspace} user={user}>
          <span>hi</span>
        </WorkspaceShell>
      </NextIntlClientProvider>,
    );
    expect(document.body).toBeTruthy();
  });
});
