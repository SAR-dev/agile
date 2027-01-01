// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DayPlanAdd } from "@/components/day-plan/day-plan-add";
import type { PlanSuggestions } from "@/lib/day-plan/suggestions";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({ search: vi.fn(), suggestions: vi.fn() }));

vi.mock("@/app/actions/day-plan", () => ({
  searchDayPlanSourcesAction: (input: unknown) => mocks.search(input),
  planSuggestionsAction: (input: unknown) => mocks.suggestions(input),
}));

const suggestions: PlanSuggestions = {
  inProgress: [{ sourceType: "ticket", id: "t-1", target: "ENG-1 · Fix login", href: "/w/demo/tickets/ENG-1" }],
  sprint: [],
  overdue: [{ sourceType: "ticket", id: "t-2", target: "ENG-2 · Old work", href: "/w/demo/tickets/ENG-2" }],
  todos: [{ sourceType: "page", id: "p-1", target: "Handbook", href: "/w/demo/wiki/DOCS/p-1" }],
};

function renderAdd(overrides: Partial<React.ComponentProps<typeof DayPlanAdd>> = {}) {
  const onAdd = vi.fn();
  const onAddText = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <DayPlanAdd workspaceId="w-1" workspaceSlug="demo" day="2026-12-22" busy={false} onAdd={onAdd} onAddText={onAddText} {...overrides} />
    </NextIntlClientProvider>,
  );
  return { onAdd, onAddText };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.suggestions.mockResolvedValue({ ok: true, data: suggestions });
  mocks.search.mockResolvedValue({ ok: true, data: [] });
});

afterEach(() => cleanup());

const textForm = (input: HTMLElement) => within(input.closest("form") as HTMLFormElement);
const toText = () => fireEvent.click(screen.getByRole("button", { name: en.dayPlan.switchToText }));

describe("DayPlanAdd", () => {
  it("shows one input at a time and switches with the button", async () => {
    renderAdd();
    const search = screen.getByLabelText(en.dayPlan.addLabel);
    expect(screen.queryByLabelText(en.dayPlan.addTextPlaceholder)).toBeNull();
    fireEvent.change(search, { target: { value: "found" } });
    expect(screen.getByRole("list", { name: en.dayPlan.resultsAria })).toBeTruthy();

    toText();
    expect(screen.queryByLabelText(en.dayPlan.addLabel)).toBeNull();
    expect(screen.queryByRole("list", { name: en.dayPlan.resultsAria })).toBeNull();
    expect(document.activeElement).toBe(screen.getByLabelText(en.dayPlan.addTextPlaceholder));
    expect(await screen.findByText("ENG-1 · Fix login")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.switchToSearch }));
    expect((screen.getByLabelText(en.dayPlan.addLabel) as HTMLInputElement).value).toBe("found");
  });

  it("shows grouped suggestions and adds one, then hides it", async () => {
    const { onAdd } = renderAdd();
    expect(await screen.findByText(en.dayPlan.suggestions.inProgress)).toBeTruthy();
    expect(screen.getByText(en.dayPlan.suggestions.overdue)).toBeTruthy();
    expect(screen.getByText(en.dayPlan.suggestions.todos)).toBeTruthy();
    expect(screen.queryByText(en.dayPlan.suggestions.sprint)).toBeNull();
    expect(mocks.suggestions).toHaveBeenCalledWith({ workspaceId: "w-1", day: "2026-12-22" });

    // The first Add button is the overdue group's.
    const firstAdd = screen.getAllByRole("button", { name: en.dayPlan.add })[0];
    if (firstAdd) fireEvent.click(firstAdd);
    expect(onAdd).toHaveBeenCalledWith("ticket", "t-2", false);
    await waitFor(() => expect(screen.queryByText("ENG-2 · Old work")).toBeNull());
  });

  it("replaces suggestions with search results while typing", async () => {
    renderAdd();
    expect(await screen.findByText("ENG-1 · Fix login")).toBeTruthy();
    mocks.search.mockResolvedValue({
      ok: true,
      data: [{ sourceType: "ticket", id: "t-9", target: "ENG-9 · Found", href: "/w/demo/tickets/ENG-9" }],
    });
    fireEvent.change(screen.getByLabelText(en.dayPlan.addLabel), { target: { value: "found" } });
    expect(await screen.findByText("ENG-9 · Found")).toBeTruthy();
    expect(screen.queryByText(en.dayPlan.suggestions.inProgress)).toBeNull();
    expect(screen.getByRole("list", { name: en.dayPlan.resultsAria })).toBeTruthy();
  });

  it("adds a plain-text item, hidden with the eye button", async () => {
    const { onAddText } = renderAdd();
    toText();
    const input = await screen.findByLabelText(en.dayPlan.addTextPlaceholder);
    fireEvent.change(input, { target: { value: "  support rotation  " } });
    fireEvent.click(screen.getByRole("button", { name: en.dayPlan.addTextHidden }));
    expect(onAddText).toHaveBeenCalledWith("support rotation", true);
    expect((input as HTMLInputElement).value).toBe("");

    fireEvent.change(input, { target: { value: "on call" } });
    const submitAdd = textForm(input).getByRole("button", { name: en.dayPlan.add });
    fireEvent.click(submitAdd);
    expect(onAddText).toHaveBeenCalledWith("on call", false);
  });

  it("does not add empty text", async () => {
    const { onAddText } = renderAdd();
    toText();
    const input = await screen.findByLabelText(en.dayPlan.addTextPlaceholder);
    fireEvent.change(input, { target: { value: "   " } });
    const submit = textForm(input).getByRole("button", { name: en.dayPlan.add });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(onAddText).not.toHaveBeenCalled();
  });
});
