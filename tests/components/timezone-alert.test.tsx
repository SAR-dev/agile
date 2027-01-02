// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ update: vi.fn(), refresh: vi.fn() }));
vi.mock("@/app/actions/preferences", () => ({ updateTimezoneAction: mocks.update }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

import { TimezoneAlert } from "@/components/shell/timezone-alert";

/** Pretends the computer is on `zone`; formatting with an explicit zone stays real. */
function computerOn(zone: string) {
  const real = Intl.DateTimeFormat.prototype.resolvedOptions;
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...real.call(this), timeZone: zone };
  });
}

const show = (timeZone: string) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TimezoneAlert timeZone={timeZone} />
    </NextIntlClientProvider>,
  );

const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  mocks.update.mockResolvedValue({ ok: true, data: { timezone: "Asia/Tokyo" } });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TimezoneAlert", () => {
  it("names both zones on a mismatch", () => {
    computerOn("Asia/Tokyo");
    show("UTC");
    expect(screen.getByRole("status").textContent).toContain("Your computer is on Asia/Tokyo, but your settings use UTC.");
  });

  it.each([
    ["the same zone", "Asia/Tokyo", "Asia/Tokyo"],
    ["an alias", "Asia/Calcutta", "Asia/Kolkata"],
    ["a placeholder zone", "Etc/Unknown", "UTC"],
  ])("stays quiet for %s", (_name, computer, settings) => {
    computerOn(computer);
    show(settings);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("alerts when zones differ only in daylight saving time", () => {
    computerOn("Europe/London");
    show("UTC");
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("stays dismissed for the same pair and returns for another", () => {
    computerOn("Asia/Tokyo");
    show("UTC");
    fireEvent.click(button(en.timezoneAlert.dismiss));
    expect(screen.queryByRole("status")).toBeNull();
    cleanup();
    show("UTC");
    expect(screen.queryByRole("status")).toBeNull();
    cleanup();
    show("Europe/Paris");
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("saves the computer's zone, then refreshes", async () => {
    computerOn("Asia/Tokyo");
    show("UTC");
    fireEvent.click(button("Use Asia/Tokyo"));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.update).toHaveBeenCalledWith({ timezone: "Asia/Tokyo" });
  });
});
