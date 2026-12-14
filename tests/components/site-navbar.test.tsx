// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { SiteNavbar } from "@/components/shell/site-navbar";
import en from "@/messages/en.json";

afterEach(cleanup);

const renderNavbar = (props: Parameters<typeof SiteNavbar>[0]) =>
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <SiteNavbar {...props} />
    </NextIntlClientProvider>,
  );

describe("SiteNavbar", () => {
  it("shows the links next to the brand by default", () => {
    renderNavbar({});
    expect(screen.getByRole("link", { name: en.landing.appName })).toBeTruthy();
    expect(screen.getByRole("navigation")).toBeTruthy();
    expect(screen.getByRole("link", { name: en.auth.signIn })).toBeTruthy();
  });

  it("shows only the brand while loading", () => {
    renderNavbar({ brandOnly: true, languageSwitcher: true, signedIn: true });
    expect(screen.getByRole("link", { name: en.landing.appName })).toBeTruthy();
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.queryByRole("link", { name: en.auth.signIn })).toBeNull();
    expect(screen.queryByRole("link", { name: en.landing.nav.showcase })).toBeNull();
  });
});
