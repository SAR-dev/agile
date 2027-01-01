// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { Sidebar } from "@/components/shell/app-shell";
import type { SidebarItem } from "@/components/shell/nav-items";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

const items: SidebarItem[] = [
  { id: "overview", label: "Overview", href: "/admin" },
  { id: "users", label: "Users", href: "/admin/users" },
];

function show(locale: "en" | "ja" = "en", collapsed = false) {
  const messages = locale === "en" ? en : ja;
  const { container } = render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <Sidebar title="System admin" items={items} collapsed={collapsed} />
    </NextIntlClientProvider>,
  );
  return { container, wrapper: container.querySelector("div") };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("sidebar", () => {
  it("has no collapse toggle; only a docked panel collapses it", () => {
    const { wrapper } = show();
    expect(wrapper?.hasAttribute("data-collapsed")).toBe(false);
    expect(screen.queryByRole("button", { name: en.nav.collapseRail })).toBeNull();
    expect(screen.queryByRole("button", { name: en.nav.expandRail })).toBeNull();
    cleanup();

    show("en", true);
    expect(screen.getByRole("complementary", { name: "System admin" }).parentElement?.getAttribute("data-collapsed")).toBe("true");
    expect(screen.queryByRole("button", { name: en.nav.collapseRail })).toBeNull();
  });

  it("uses localized item labels in Japanese", () => {
    show("ja");
    expect(screen.getByRole("link", { name: "Overview" })).toBeTruthy();
  });
});
