// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rail } from "@/components/shell/rail";
import en from "@/messages/en.json";
import ja from "@/messages/ja.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/w/acme", useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

beforeEach(() => {
  window.localStorage.clear();
});

function show(locale: "en" | "ja" = "en") {
  const messages = locale === "en" ? en : ja;
  const { container } = render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <Rail workspaceName="Acme" workspaceInitials="AC" items={[]} />
    </NextIntlClientProvider>,
  );
  const nav = container.querySelector("nav");
  return { container, nav };
}

describe("rail expand/collapse toggle", () => {
  it("starts collapsed and toggles the rail width state", () => {
    const { nav } = show();
    expect(nav?.getAttribute("data-rail")).toBe("compact");
    const toggle = screen.getByRole("button", { name: en.nav.expandRail });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(toggle);
    expect(nav?.getAttribute("data-rail")).toBe("full");
    const collapse = screen.getByRole("button", { name: en.nav.collapseRail });
    expect(collapse.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(collapse);
    expect(nav?.getAttribute("data-rail")).toBe("compact");
  });

  it("remembers the expanded choice across remounts", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: en.nav.expandRail }));
    expect(window.localStorage.getItem("layout:rail-expanded")).toBe("1");
    cleanup();

    const second = show();
    expect(second.nav?.getAttribute("data-rail")).toBe("full");
    expect(screen.getByRole("button", { name: en.nav.collapseRail })).toBeTruthy();
  });

  it("uses localized labels in Japanese", () => {
    show("ja");
    expect(screen.getByRole("button", { name: ja.nav.expandRail })).toBeTruthy();
  });
});
