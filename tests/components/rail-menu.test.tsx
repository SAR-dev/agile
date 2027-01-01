// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { railItems } from "@/components/shell/nav-items";
import { Rail } from "@/components/shell/rail";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({
  useParams: () => ({ ws: "acme" }),
  usePathname: () => "/w/acme",
  useRouter: () => ({ push: vi.fn() }),
}));

afterEach(() => cleanup());

function show(section: "home" | "board" | "settings") {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <Rail items={railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, section, false)} />
    </NextIntlClientProvider>,
  );
}

describe("rail", () => {
  it("shows four labelled areas and keeps the rest in More", async () => {
    show("home");
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(["home", "projects", "wiki", "reports"]);
    fireEvent.keyDown(screen.getByRole("button", { name: en.nav.more }), { key: "Enter" });
    expect((await screen.findByRole("menuitem", { name: "settings" })).getAttribute("href")).toBe("/w/acme/settings");
  });

  it("marks Projects inside a project", () => {
    show("board");
    expect(screen.getByRole("link", { name: "projects" }).getAttribute("aria-current")).toBe("page");
  });

  it("highlights the More tile when the active section lives inside it", async () => {
    show("settings");
    const more = screen.getByRole("button", { name: en.nav.more });
    expect(more.className).toContain("bg-card");
    fireEvent.keyDown(more, { key: "Enter" });
    expect((await screen.findByRole("menuitem", { name: "settings" })).getAttribute("aria-current")).toBe("page");
  });

  it("offers AI chat in More only when enabled for the workspace", async () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail items={railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC", aiChat: true }, "home", false)} />
      </NextIntlClientProvider>,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: en.nav.more }), { key: "Enter" });
    expect((await screen.findByRole("menuitem", { name: "aiChat" })).getAttribute("href")).toBe("/w/acme/chat");
  });

  it("shows the account avatar when signed in, and nothing at the foot when not", () => {
    const { rerender, container } = render(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail
          items={railItems((key) => key, { slug: "acme", name: "Acme", initials: "AC" }, "home", false)}
          user={{ id: "u1", name: "Alice" }}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("button", { name: en.nav.accountNamed.replace("{name}", "Alice") })).toBeTruthy();
    rerender(
      <NextIntlClientProvider locale="en" messages={en}>
        <Rail items={[]} signedIn={false} />
      </NextIntlClientProvider>,
    );
    expect(screen.queryByRole("button", { name: en.nav.accountNamed.replace("{name}", "Alice") })).toBeNull();
    expect(container.querySelectorAll("nav a")).toHaveLength(0);
  });
});
