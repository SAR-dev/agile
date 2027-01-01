// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";
import { TicketPanelDetails } from "@/components/tickets/ticket-panel-details";
import type { TicketDetail } from "@/lib/tickets/types";
import en from "@/messages/en.json";

afterEach(() => cleanup());

const ticket = {
  id: "t1",
  key: "ENG-7",
  createdAt: "2026-01-01T00:00:00.000Z",
  projectKey: "ENG",
  number: 7,
  title: "Login fails",
  type: "bug",
  typeName: "Bug",
  typeColor: "bug",
  typeParentRule: "none",
  status: "in_progress",
  statusName: "In progress",
  category: "doing",
  priority: "high",
  assignee: { id: "u1", name: "Ada Lovelace", email: "ada@example.test" },
  reporter: { id: "u2", name: "Mo Member", email: "mo@example.test" },
  points: 3,
  labels: [{ id: "l1", name: "urgent", color: "red" }],
  epicTitle: null,
  sprintId: "s1",
  sprintName: "Sprint 1",
  releaseId: null,
  releaseName: null,
  componentId: null,
  componentName: null,
  rank: "a0",
  updatedAt: "2026-01-02T00:00:00.000Z",
  startDate: null,
  dueDate: null,
  inTriage: false,
  triageSnoozedUntil: null,
  parentId: null,
  childDone: 0,
  childTotal: 0,
  childPoints: 0,
  childDonePoints: 0,
  checklistDone: 0,
  checklistTotal: 0,
  blocked: false,
  description: "Broken",
  descriptionJson: null,
  customFields: {},
  resolvedAt: null,
  triagedAt: null,
  parentKey: null,
  watchers: [],
  watching: false,
  checklist: [],
  events: [],
  children: [],
  linked: [],
  meeting: null,
} as unknown as TicketDetail;

describe("TicketPanelDetails", () => {
  it("shows read-only details and a link to the full page without editable controls", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <TicketPanelDetails ws="demo" ticket={ticket} />
      </NextIntlClientProvider>,
    );
    const link = screen.getByRole("link", { name: en.tickets.editOnFullPage });
    expect(link.getAttribute("href")).toBe("/w/demo/tickets/ENG-7");
    expect(screen.getByText("Ada Lovelace")).toBeTruthy();
    expect(screen.getByText("In progress")).toBeTruthy();
    expect(screen.getByText("Sprint 1")).toBeTruthy();
    expect(screen.getByText("urgent")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
