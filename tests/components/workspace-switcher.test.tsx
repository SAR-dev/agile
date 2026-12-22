// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceSwitcher } from "@/components/shell/workspace-switcher";
import en from "@/messages/en.json";

vi.mock("@/app/actions/project-nav", () => ({
  myWorkspacesAction: vi.fn(async () => ({
    ok: true,
    data: [
      { id: "1", slug: "acme", name: "Acme", iconKey: null },
      { id: "2", slug: "other", name: "Other", iconKey: null },
    ],
  })),
}));

afterEach(cleanup);

describe("WorkspaceSwitcher", () => {
  it("lists the caller's workspaces, marks the current one and links to the full list", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <WorkspaceSwitcher initials="AC" name="Acme" href="/w/acme" />
      </NextIntlClientProvider>,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "Workspace menu: Acme" }), { key: "Enter" });

    const current = await screen.findByRole("menuitem", { name: /Acme/ });
    expect(current.getAttribute("href")).toBe("/w/acme");
    expect(current.getAttribute("aria-current")).toBe("true");
    expect(screen.getByRole("menuitem", { name: /Other/ }).getAttribute("href")).toBe("/w/other");
    expect(screen.getByRole("menuitem", { name: en.nav.allWorkspaces }).getAttribute("href")).toBe("/w");
  });
});
