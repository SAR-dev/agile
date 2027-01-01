// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectCard } from "@/components/shell/project-card";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/w/acme/p/ENG/board", useRouter: () => ({ push: vi.fn() }) }));

// Pin "today" so the dot assertions do not depend on the day the suite runs.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const current = { projectId: "p1", projectKey: "ENG", name: "Engineering", iconKey: null };
const sprint = { name: "Sprint 7", startDate: "2026-12-28", endDate: "2027-01-10" };

function show(props: Partial<React.ComponentProps<typeof ProjectCard>> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectCard name="Engineering" current={current} {...props} />
    </NextIntlClientProvider>,
  );
}

describe("ProjectCard", () => {
  it("leaves the project name to the rail and top bar; the icon strip keeps the mark", () => {
    const { container } = show({ sprint });
    expect(screen.queryByText("Engineering")).toBeNull();
    expect(container.querySelector("button")).toBeNull();
    expect(screen.queryByRole("menuitem")).toBeNull();
    expect(container.querySelector(".rounded-xl")?.className).not.toContain("bg-card");
    expect(container.querySelector(".rounded-xl")?.className).not.toContain("shadow-sm");
    expect(container.querySelector(".side-wide\\:hidden")?.getAttribute("title")).toBe("Engineering");
  });

  it("shows the active sprint's day and one dot per day, highlighting today", () => {
    const { container } = show({ sprint });
    const dots = [...container.querySelectorAll("div[aria-hidden='true'] > span")];
    expect(dots).toHaveLength(14);
    expect(dots[4]?.className).toContain("bg-primary"); // 2027-01-01 is day 5 of 14
    expect(dots[5]?.className).not.toContain("bg-primary");
    expect(screen.getByText(en.nav.sprintDay.replace("{name}", "Sprint 7").replace("{day}", "5").replace("{total}", "14"))).toBeTruthy();
  });

  it("hides sprint progress when there is no active sprint", () => {
    const { container } = show({ sprint: null });
    expect(container.querySelectorAll("div[aria-hidden='true'] > span")).toHaveLength(0);
    expect(screen.getByText(en.nav.project)).toBeTruthy();
  });

  it("holds the place while the project navigation loads", () => {
    show({ sprint: undefined });
    expect(screen.queryByText(en.nav.project)).toBeNull();
  });

  it("caps the dot row for sprints longer than 14 days", () => {
    const { container } = show({ sprint: { name: "Long", startDate: "2026-01-01", endDate: "2026-02-28" } });
    const dots = [...container.querySelectorAll("div[aria-hidden='true'] > span")];
    expect(dots).toHaveLength(14);
  });
});
