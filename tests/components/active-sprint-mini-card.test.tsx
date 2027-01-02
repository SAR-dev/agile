// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { ActiveSprintMiniCard } from "@/components/home/active-sprint-mini-card";
import en from "@/messages/en.json";

afterEach(() => cleanup());

describe("ActiveSprintMiniCard", () => {
  it("labels point totals as points and clamps the progress percentage", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ActiveSprintMiniCard name="Sprint 1" daysLeft={3} completed={8} total={20} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(en.home.pointsDone.replace("{completed}", "8").replace("{total}", "20"))).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
    expect(screen.getByText("40%")).toBeTruthy();
  });

  it("handles zero committed points without dividing by zero", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ActiveSprintMiniCard name="Empty" daysLeft={0} completed={0} total={0} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  });
});
