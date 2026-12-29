// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Sidebar } from "@/components/shell/app-shell";
import type { SidebarItem } from "@/components/shell/nav-items";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const items: SidebarItem[] = [
  { id: "overview", label: "Overview", href: "/admin" },
  { id: "users", label: "Users", href: "/admin/users" },
];

function show(locale: "en" | "ja" = "en", collapsible = true) {
  const messages = locale === "en" ? en : ja;
  const { container } = render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <Sidebar title="System admin" items={items} collapsible={collapsible} />
    </NextIntlClientProvider>,
  );
  // The root div carries data-collapsed; the aside (nav target) sits inside it.
  const wrapper = container.querySelector("div");
  return { container, wrapper };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

beforeEach(() => {
  window.localStorage.clear();
});

describe("admin sidebar collapse toggle", () => {
  it("starts expanded and toggles the icon-strip state", () => {
    const { wrapper } = show();
    expect(wrapper?.hasAttribute("data-collapsed")).toBe(false);
    const toggle = screen.getByRole("button", { name: en.nav.collapseRail });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(toggle);
    expect(wrapper?.getAttribute("data-collapsed")).toBe("true");
    const expand = screen.getByRole("button", { name: en.nav.expandRail });
    expect(expand.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(expand);
    expect(wrapper?.hasAttribute("data-collapsed")).toBe(false);
  });

  it("remembers the collapsed choice across remounts", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: en.nav.collapseRail }));
    expect(window.localStorage.getItem("layout:admin-sidebar-collapsed")).toBe("1");
    cleanup();

    const second = show();
    expect(second.wrapper?.getAttribute("data-collapsed")).toBe("true");
    expect(screen.getByRole("button", { name: en.nav.expandRail })).toBeTruthy();
  });

  it("renders no toggle where the sidebar is not collapsible", () => {
    show("en", false);
    expect(screen.queryByRole("button", { name: en.nav.collapseRail })).toBeNull();
  });

  it("uses localized labels in Japanese", () => {
    show("ja");
    expect(screen.getByRole("button", { name: ja.nav.collapseRail })).toBeTruthy();
  });
});
