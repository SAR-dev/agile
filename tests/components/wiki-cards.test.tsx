// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { PageCard } from "@/components/wiki/page-card";
import { SpaceCard } from "@/components/wiki/space-card";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const wrap = (ui: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={{ wiki: en.wiki }}>
    {ui}
  </NextIntlClientProvider>
);

describe("wiki cards", () => {
  it("render the page title as a real link when an href is given", () => {
    render(wrap(<PageCard title="Handbook" author="Ana" href="/w/demo/wiki/ENG/123" />));
    const link = screen.getByRole("link", { name: "Handbook" });
    expect(link.getAttribute("href")).toBe("/w/demo/wiki/ENG/123");
  });

  it("fall back to a button without an href", () => {
    render(wrap(<PageCard title="Handbook" author="Ana" onOpen={() => undefined} />));
    expect(screen.getByRole("button", { name: "Handbook" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Handbook" })).toBeNull();
  });

  it("render the space open arrow as a link when an href is given", () => {
    render(wrap(<SpaceCard name="Engineering" spaceKey="ENG" href="/w/demo/wiki/ENG" />));
    expect(screen.getByRole("link", { name: en.wiki.openSpace.replace("{name}", "Engineering") }).getAttribute("href")).toBe(
      "/w/demo/wiki/ENG",
    );
  });
});
