// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Bell, CircleDot, Layers } from "lucide-react";
import { NextIntlClientProvider } from "next-intl";
import type * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell, Sidebar, type SidebarItem, Topbar } from "@/components/shell/app-shell";
import en from "@/messages/en.json";

vi.mock("@/components/shell/nav-progress", () => ({ NavProgress: () => null }));
vi.mock("@/components/ui/resize-handle", () => ({
  ResizeHandle: () => null,
  useResizableWidth: () => ({ width: 220 }),
}));

const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>
    {node}
  </NextIntlClientProvider>
);

afterEach(() => cleanup());
beforeEach(() => {
  window.localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

describe("AppShell", () => {
  it("renders the skip link and all shell regions", () => {
    render(
      wrap(
        <AppShell
          rail={<div data-testid="rail">Rail</div>}
          sidebar={<div data-testid="sidebar">Sidebar</div>}
          topbar={<Topbar breadcrumb={["Demo Engineering", "Board"]} />}
          mobileNav={<div data-testid="mobile">Mobile</div>}
          dock={<div data-testid="dock">Dock</div>}
        >
          <div>Main content</div>
        </AppShell>,
      ),
    );
    expect(screen.getByText(en.nav.skipToContent).getAttribute("href")).toBe("#main");
    expect(screen.getByTestId("rail")).toBeTruthy();
    expect(screen.getByTestId("sidebar")).toBeTruthy();
    expect(screen.getByTestId("dock")).toBeTruthy();
    expect(screen.getByRole("main").textContent).toContain("Main content");
    expect(screen.getByRole("navigation", { name: en.nav.breadcrumb }).textContent).toContain("Board");
  });

  it("hides sidebar, mobile nav, main and dock in full-screen mode", () => {
    render(
      wrap(
        <AppShell
          sidebar={<div data-testid="sidebar">Sidebar</div>}
          topbar={<Topbar breadcrumb={["Demo Engineering", "Board"]} />}
          mobileNav={<div data-testid="mobile">Mobile</div>}
          dock={<div data-testid="dock">Dock</div>}
          fullScreen
          fullScreenSlot={<div data-testid="fullscreen">Full screen</div>}
        >
          <div>Main content</div>
        </AppShell>,
      ),
    );
    expect(screen.getByTestId("fullscreen")).toBeTruthy();
    expect(screen.getByRole("main").className).toContain("hidden");
    expect(screen.getByTestId("mobile").parentElement?.className).toContain("hidden");
    expect(screen.getByTestId("dock").parentElement?.className).toContain("hidden");
  });
});

describe("Topbar", () => {
  it("links the first crumb to homeHref and marks the last crumb", () => {
    render(wrap(<Topbar breadcrumb={["Admin", "Users"]} homeHref="/" actions={<span data-testid="extra">Extra</span>} />));
    expect(screen.getByRole("link", { name: "Admin" }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("navigation", { name: en.nav.breadcrumb }).textContent).toContain("›");
    expect(screen.getByTestId("extra")).toBeTruthy();
  });

  it("wires search, shows the create menu slot and marks compact mode", () => {
    const onSearch = vi.fn();
    render(wrap(<Topbar breadcrumb={["Board"]} onSearch={onSearch} createMenu={<button type="button">New thing</button>} compact />));
    fireEvent.click(screen.getByRole("button", { name: en.nav.searchOrJump }));
    expect(screen.getByRole("button", { name: "New thing" })).toBeTruthy();
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: en.nav.searchOrJump }).getAttribute("data-compact")).toBe("true");
  });

  it("shows the workspace brand link and keyboard hint on a wide top bar", () => {
    render(
      wrap(<Topbar breadcrumb={["Demo Engineering", "Board"]} brand={{ label: "Demo Engineering", href: "/w/demo" }} onSearch={vi.fn()} />),
    );
    expect(screen.getByRole("link", { name: "Demo Engineering" }).getAttribute("href")).toBe("/w/demo");
    expect(screen.getByText(en.nav.commandKey)).toBeTruthy();
    expect(screen.getByRole("navigation", { name: en.nav.breadcrumb }).textContent).toContain("Board");
  });
});

describe("Sidebar", () => {
  const items: SidebarItem[] = [
    { id: "a", label: "Overview", href: "/w/acme", icon: CircleDot, group: "work" },
    { id: "b", label: "Reports", href: "/w/acme/reports", icon: Layers, badge: 3, separated: true },
    { id: "c", label: "Alerts", href: "/w/acme/alerts", icon: Bell, dot: true, active: true },
  ];

  it("renders group headings, badges, dots and active state", () => {
    render(
      wrap(
        <Sidebar
          title="Demo Engineering"
          items={items}
          starred={[{ id: "star", label: "Starred project", href: "/w/acme/p/DEMO" }]}
          tree={<div>Tree</div>}
          footer={<div data-testid="footer">Footer</div>}
        />,
      ),
    );
    expect(screen.getByRole("complementary", { name: "Demo Engineering" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Overview" })).toBeTruthy();
    expect(screen.getByText(en.nav.groupWork)).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Alerts" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Alerts" }).className).toContain("bg-primary");
    expect(screen.getByText("Tree")).toBeTruthy();
    expect(screen.getByText("Starred project")).toBeTruthy();
    expect(screen.getByTestId("footer")).toBeTruthy();
  });

  it("toggles the sidebar collapse and remembers it", () => {
    render(wrap(<Sidebar title="Admin" items={items} />));
    const toggle = screen.getByRole("button", { name: en.nav.collapseRail });
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: en.nav.expandRail })).toBeTruthy();
    expect(window.localStorage.getItem("layout:sidebar-collapsed")).toBe("1");
    expect(screen.getByRole("complementary", { name: "Admin" }).parentElement?.getAttribute("data-collapsed")).toBe("true");
  });
});
