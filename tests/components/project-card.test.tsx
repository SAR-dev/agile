// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectCard } from "@/components/shell/project-card";
import en from "@/messages/en.json";

vi.mock("next/navigation", () => ({ usePathname: () => "/w/acme/p/ENG/board", useRouter: () => ({ push: vi.fn() }) }));

afterEach(() => cleanup());

const projects = [
  { projectId: "p1", projectKey: "ENG", name: "Engineering", iconKey: null },
  { projectId: "p2", projectKey: "OPS", name: "Operations", iconKey: null },
];

const sprint = { name: "Sprint 7", startDate: "2026-12-28", endDate: "2027-01-10" };

function show(props: Partial<React.ComponentProps<typeof ProjectCard>> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectCard name="Engineering" current={projects[0]} projects={projects} workspaceSlug="acme" {...props} />
    </NextIntlClientProvider>,
  );
}

describe("ProjectCard", () => {
  it("switches projects and links to all projects", async () => {
    show();
    fireEvent.keyDown(screen.getByRole("button", { name: `${en.nav.switchProject}: Engineering` }), { key: "Enter" });
    expect((await screen.findByRole("menuitem", { name: "Engineering" })).getAttribute("href")).toBe("/w/acme/p/ENG/board");
    expect(screen.getByRole("menuitem", { name: "Operations" }).getAttribute("href")).toBe("/w/acme/p/OPS/board");
    expect(screen.getByRole("menuitem", { name: en.nav.allProjects }).getAttribute("href")).toBe("/w/acme/projects");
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
  });

  it("caps the dot row for sprints longer than 14 days", () => {
    const { container } = show({ sprint: { name: "Long", startDate: "2026-01-01", endDate: "2026-02-28" } });
    const dots = [...container.querySelectorAll("div[aria-hidden='true'] > span")];
    expect(dots).toHaveLength(14);
  });
});
