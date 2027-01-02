// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DayPlanAdd } from "@/components/day-plan/day-plan-add";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ search: vi.fn() }));

vi.mock("@/app/actions/day-plan", () => ({ searchDayPlanSourcesAction: (input: unknown) => mocks.search(input) }));

const hit = { sourceType: "ticket", id: "t-9", target: "ENG-9 · Found", href: "/w/demo/tickets/ENG-9" };

function renderAdd() {
  const onAdd = vi.fn();
  const onAddText = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <DayPlanAdd workspaceId="w-1" workspaceSlug="demo" busy={false} onAdd={onAdd} onAddText={onAddText} />
    </NextIntlClientProvider>,
  );
  return { onAdd, onAddText };
}

const searchInput = () => screen.getByLabelText(en.dayPlan.addLabel) as HTMLInputElement;
const toText = () => fireEvent.click(screen.getByRole("radio", { name: en.dayPlan.modeText }));
const toggleVisibility = () => fireEvent.click(screen.getByRole("button", { name: en.dayPlan.visibleState }));
const submit = (input: HTMLElement) => fireEvent.submit(input.closest("form") as HTMLFormElement);
const type = async (value: string) => {
  fireEvent.change(searchInput(), { target: { value } });
  await act(() => vi.advanceTimersByTimeAsync(300));
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mocks.search.mockResolvedValue({ ok: true, data: [hit] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("DayPlanAdd", () => {
  it("shows one input at a time and keeps what was typed in each", () => {
    renderAdd();
    fireEvent.change(searchInput(), { target: { value: "found" } });
    toText();
    expect(screen.queryByLabelText(en.dayPlan.addLabel)).toBeNull();
    expect(screen.queryByRole("list", { name: en.dayPlan.resultsAria })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText(en.dayPlan.addTextPlaceholder));
    // Pressing the selected mode again keeps it.
    toText();
    expect(screen.getByLabelText(en.dayPlan.addTextPlaceholder)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: en.dayPlan.modeSearch }));
    expect(searchInput().value).toBe("found");
  });

  it("adds a result by clicking its row, then clears the search", async () => {
    const { onAdd } = renderAdd();
    await type("found");
    fireEvent.click(screen.getByRole("button", { name: /ENG-9 · Found/ }));
    expect(onAdd).toHaveBeenCalledWith("ticket", "t-9", false);
    expect(searchInput().value).toBe("");
  });

  it("takes the first match on Enter only once the results are for the typed query", async () => {
    const { onAdd } = renderAdd();
    await type("found");
    fireEvent.change(searchInput(), { target: { value: "other" } });
    submit(searchInput());
    expect(onAdd).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(300));
    toggleVisibility();
    submit(searchInput());
    expect(onAdd).toHaveBeenCalledWith("ticket", "t-9", true);
  });

  it("says so when nothing matches", async () => {
    mocks.search.mockResolvedValue({ ok: true, data: [] });
    renderAdd();
    await type("zzz");
    expect(screen.getByText(en.dayPlan.noMatchesHint)).toBeTruthy();
  });

  it("adds trimmed text, hidden when chosen, and ignores empty text", () => {
    const { onAddText } = renderAdd();
    toText();
    const input = screen.getByLabelText(en.dayPlan.addTextPlaceholder) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "   " } });
    submit(input);
    expect(onAddText).not.toHaveBeenCalled();
    toggleVisibility();
    fireEvent.change(input, { target: { value: "  support rotation  " } });
    submit(input);
    expect(onAddText).toHaveBeenCalledWith("support rotation", true);
    expect(input.value).toBe("");
  });
});
