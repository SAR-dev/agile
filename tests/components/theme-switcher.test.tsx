// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeSwitcher } from "@/components/system/theme-switcher";
import en from "@/messages/en.json";

const setCookie = vi.fn(async (_input: unknown) => ({ ok: true }));
const update = vi.fn(async (_input: unknown) => ({ ok: true }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/theme", () => ({ setThemeCookieAction: (input: unknown) => setCookie(input) }));
vi.mock("@/app/actions/preferences", () => ({ updateThemeAction: (input: unknown) => update(input) }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const show = (signedIn = false) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ThemeSwitcher signedIn={signedIn} />
    </NextIntlClientProvider>,
  );
const button = (name: string) => screen.getByRole("button", { name });

describe("ThemeSwitcher", () => {
  it("marks the theme on <html> as pressed", () => {
    document.documentElement.dataset.theme = "system";
    show();
    expect(button("System").getAttribute("aria-pressed")).toBe("true");
    expect(button("Light").getAttribute("aria-pressed")).toBe("false");
  });

  it("applies the choice at once and writes the cookie when signed out", async () => {
    document.documentElement.dataset.theme = "light";
    show();
    fireEvent.click(button("Dark"));
    expect(document.documentElement.dataset.theme).toBe("dark");
    await waitFor(() => expect(setCookie).toHaveBeenCalledWith({ theme: "dark" }));
    expect(update).not.toHaveBeenCalled();
  });

  it("stores the preference when signed in", async () => {
    document.documentElement.dataset.theme = "light";
    show(true);
    fireEvent.click(button("Dark"));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ theme: "dark" }));
    expect(setCookie).not.toHaveBeenCalled();
  });
});
