// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRuleAction, updateRuleAction } from "@/app/actions/automations";
import { AutomationsClient } from "@/app/w/[ws]/settings/automations/automations-client";
import type { RuleView } from "@/lib/automations/service";
import en from "@/messages/en.json";

vi.mock("@/app/actions/automations", () => ({
  createRuleAction: vi.fn(async () => ({ ok: false, error: { message: "stop" } })),
  updateRuleAction: vi.fn(async () => ({ ok: false, error: { message: "stop" } })),
  deleteRuleAction: vi.fn(),
  dryRunAction: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const rule: RuleView = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Deploy hook",
  trigger: "ticket.status_changed",
  conditions: [{ field: "custom:points", op: "eq", value: 3 }],
  actions: [{ type: "call_webhook", event: "deploy", payload: { env: "prod" } }],
  enabled: true,
  actorId: null,
  projectId: null,
  disabledReason: null,
  createdBy: "u1",
  createdAt: "2026-01-01T00:00:00.000Z",
  lastRunAt: null,
  nextRunAt: null,
};

const formData = {
  statuses: [],
  types: [],
  options: {
    projects: [],
    members: [],
    sprints: [],
    releases: [],
    components: [],
    templates: [],
    labels: [],
    chatChannels: [],
    customFields: [{ key: "points", label: "Story points", kind: "number", options: [] }],
  },
};

function setup() {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AutomationsClient slug="acme" initial={[rule]} canManage formData={formData} />
    </NextIntlClientProvider>,
  );
}

const form = () => within(screen.getByRole("form"));

describe("AutomationsClient editing", () => {
  it("shows the translated trigger and loads a rule into the form", () => {
    setup();
    const row = screen.getByText("Deploy hook").closest("li") as HTMLElement;
    expect(within(row).getByText("Status changed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect((form().getByLabelText("Name") as HTMLInputElement).value).toBe("Deploy hook");
    expect(form().getByRole("combobox", { name: "Field" }).textContent).toContain("Story points");
    expect(form().getByRole("button", { name: "Save changes" })).toBeTruthy();
  });

  it("sends only the renamed field", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(form().getByLabelText("Name"), { target: { value: "Release hook" } });
    fireEvent.click(form().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(updateRuleAction).toHaveBeenCalledWith({ slug: "acme", id: rule.id, name: "Release hook" }));
  });

  it("duplicates with the stored payload, and Cancel returns to a blank form", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Duplicate" }));
    fireEvent.click(form().getByRole("button", { name: "Create rule" }));
    await waitFor(() =>
      expect(createRuleAction).toHaveBeenCalledWith({
        slug: "acme",
        name: "Copy of Deploy hook",
        trigger: rule.trigger,
        conditions: rule.conditions,
        actions: rule.actions,
        projectId: null,
        actorId: null,
        enabled: true,
      }),
    );
    fireEvent.click(await form().findByRole("button", { name: "Cancel" }));
    expect((form().getByLabelText("Name") as HTMLInputElement).value).toBe("");
  });

  it("edits a schedule rule without rewriting its schedule", async () => {
    const value = { cadence: "daily", weekdays: [], monthDay: 1, startDate: "2026-01-05" };
    const scheduled: RuleView = {
      ...rule,
      trigger: "schedule",
      conditions: [
        { field: "schedule", op: "eq", value },
        { field: "type", op: "eq", value: "bug" },
      ],
    };
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <AutomationsClient slug="acme" initial={[scheduled]} canManage formData={formData} />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect((form().getByLabelText("Start date") as HTMLInputElement).value).toBe("2026-01-05");
    fireEvent.change(form().getByLabelText("Name"), { target: { value: "Nightly" } });
    fireEvent.click(form().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(updateRuleAction).toHaveBeenCalledWith({ slug: "acme", id: rule.id, name: "Nightly" }));
  });

  it("opens recipes first when empty and switches to the visible prefilled rule form on Use", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <AutomationsClient slug="acme" initial={[]} canManage formData={formData} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByRole("tab", { name: "Start from a recipe" }).getAttribute("aria-selected")).toBe("true");
    const cards = screen.getAllByRole("button", { name: "Use" });
    fireEvent.click(cards[0] as HTMLElement);
    expect(screen.getByRole("tab", { name: en.workspace.automationsTitle }).getAttribute("aria-selected")).toBe("true");
    expect(
      screen.getByText(en.workspace.automationRecipeSelected.replace("{name}", en.workspace.automationRecipeAssignToCreator)),
    ).toBeTruthy();
    expect(form().getByRole("button", { name: "Create rule" })).toBeTruthy();
  });
});
