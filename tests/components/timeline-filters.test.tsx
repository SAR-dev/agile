// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimelineFilters } from "@/components/projects/timeline/timeline-filters";
import en from "@/messages/en.json";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const options = {
  assignees: [{ value: "u1", label: "Ana" }],
  types: [{ value: "story", label: "Story" }],
  sprints: [{ value: "s1", label: "Sprint 1" }],
};

const state = { category: "all" as const, overdue: false, assignee: "", type: "", sprint: "" };

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

const ui = (props: Partial<React.ComponentProps<typeof TimelineFilters>> = {}) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TimelineFilters basePath="/w/demo/p/ENG/calendar" state={state} overdueCount={2} options={options} {...props} />
    </NextIntlClientProvider>,
  );

const openSheet = () => fireEvent.click(screen.getByRole("button", { name: en.filters.button }));

describe("TimelineFilters", () => {
  it("shows nothing extra for an unfiltered timeline", () => {
    ui();
    expect(document.querySelector('[data-slot="timeline-filters"]')).not.toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("applies category, assignee, type and sprint filters as a URL", async () => {
    ui();
    openSheet();
    fireEvent.change(await screen.findByLabelText(en.calendarView.filterLabel), { target: { value: "doing" } });
    fireEvent.change(screen.getByLabelText(en.calendarView.filterAssignee), { target: { value: "u1" } });
    fireEvent.change(screen.getByLabelText(en.calendarView.filterType), { target: { value: "story" } });
    fireEvent.change(screen.getByLabelText(en.calendarView.filterSprint), { target: { value: "s1" } });
    fireEvent.click(screen.getByRole("button", { name: en.filters.apply }));
    await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
    expect(push.mock.calls[0]?.[0]).toContain("category=doing");
    expect(push.mock.calls[0]?.[0]).toContain("assignee=u1");
    expect(push.mock.calls[0]?.[0]).toContain("type=story");
    expect(push.mock.calls[0]?.[0]).toContain("sprint=s1");
  });

  it("removes active chips and clears all filters", async () => {
    ui({
      state: { category: "doing", overdue: true, assignee: "u1", type: "story", sprint: "s1" },
    });
    expect(await screen.findByText(new RegExp(en.filters.chipAssignee.replace("{name}", "Ana")))).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: en.filters.clearAll }));
    expect(push).toHaveBeenCalledWith("/w/demo/p/ENG/calendar");
  });
});
