// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountLogoutButton } from "@/components/shell/account-logout-button";
import { Sidebar } from "@/components/shell/app-shell";
import { sidebarFor } from "@/components/shell/nav-items";
import { Rail } from "@/components/shell/rail";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({
  useParams: () => ({ ws: "acme" }),
  usePathname: () => "/account/profile",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/shell/nav-progress", () => ({ NavProgress: () => null }));
vi.mock("@/components/ui/resize-handle", () => ({
  ResizeHandle: () => null,
  useResizableWidth: () => ({ width: 220 }),
}));

afterEach(() => cleanup());

describe("account sidebar", () => {
  it("groups account links, workspace switcher with current marked, help and log out", () => {
    const sidebar = sidebarFor({
      t: (key) => (en.nav as Record<string, string>)[key] ?? key,
      workspace: { slug: "acme", name: "Acme", initials: "AC" },
      section: "account",
      accountPage: "profile",
      settingsItem: "",
      adminPage: "overview",
      account: {
        userId: "u1",
        workspaces: [
          { id: "w1", slug: "acme", name: "Acme" },
          { id: "w2", slug: "other", name: "Other" },
        ],
        currentWorkspaceId: "w1",
      },
    });
    if (!sidebar) throw new Error("expected account sidebar");
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Sidebar title={sidebar.title} items={sidebar.items} footer={<AccountLogoutButton />} />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByText(en.nav.groupAccount).length).toBeGreaterThan(0);
    expect(screen.getByText(en.nav.groupSwitchWorkspace)).toBeTruthy();
    expect(screen.getByText(en.nav.groupHelp)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.nav.viewProfile }).getAttribute("href")).toBe("/w/acme/people/u1");
    expect(screen.getByRole("link", { name: /Acme/ }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByRole("link", { name: /Acme/ }).querySelector("svg[aria-label='Current']")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Other" }).getAttribute("href")).toBe("/w/other");
    expect(screen.getByRole("link", { name: en.nav.feedback }).getAttribute("href")).toBe("/feedback");
    expect(screen.getByRole("link", { name: en.nav.documentation }).getAttribute("href")).toBe("/docs");
    expect(screen.getByRole("button", { name: en.auth.logOut })).toBeTruthy();
  });

  it("links the sidenav avatar to the profile", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail items={[]} user={{ id: "u1", name: "Alice" }} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("link", { name: /Alice/ }).getAttribute("href")).toBe("/account/profile");
  });
});
