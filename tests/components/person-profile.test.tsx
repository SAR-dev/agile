// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { PersonProfile, type PersonProfileProps } from "@/components/people/person-profile";
import en from "@/messages/en.json";

const base = { id: "u1", name: "Ana Novak", email: "ana@example.test", skills: [], links: [] };

function renderProfile(props: Partial<PersonProfileProps> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <PersonProfile person={base} localTime="Mon 12:00 PM" timezone="Asia/Tokyo" {...props} />
    </NextIntlClientProvider>,
  );
}

afterEach(() => cleanup());

describe("PersonProfile", () => {
  it("shows the person's details and hides unset ones", () => {
    renderProfile({ person: { ...base, bio: "Designs onboarding.", team: "Design", skills: ["Figma"] } });
    expect(screen.getByRole("heading", { level: 1, name: "Ana Novak" })).toBeTruthy();
    expect(screen.getByRole("link", { name: base.email }).getAttribute("href")).toBe(`mailto:${base.email}`);
    for (const text of ["Designs onboarding.", "Design", "Figma", "Asia/Tokyo"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(en.account.location)).toBeNull();
    expect(screen.queryByText(en.account.noAbout)).toBeNull();
  });

  it("says when there is no bio or skill, and marks a deactivated account", () => {
    renderProfile({ person: { ...base, deactivated: true } });
    expect(screen.getByText(en.account.noAbout)).toBeTruthy();
    expect(screen.getByText(en.account.deactivated)).toBeTruthy();
  });

  it("links only web addresses", () => {
    renderProfile({ person: { ...base, links: ["https://example.test/a", "javascript:alert(1)"] } });
    expect(screen.getByRole("link", { name: "https://example.test/a" })).toBeTruthy();
    expect(screen.queryByText("javascript:alert(1)")).toBeNull();
  });

  it("offers editing only when given a link for it", () => {
    renderProfile();
    expect(screen.queryByRole("link", { name: en.account.editProfile })).toBeNull();
    cleanup();
    renderProfile({ editHref: "/account/profile" });
    expect(screen.getByRole("link", { name: en.account.editProfile }).getAttribute("href")).toBe("/account/profile");
  });
});
