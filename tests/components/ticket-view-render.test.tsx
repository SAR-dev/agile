// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TicketView } from "@/components/tickets/ticket-view";
import type { TicketDetail } from "@/lib/tickets/types";
import en from "@/messages/en.json";

const mocks = vi.hoisted(() => ({
  runCustom: vi.fn(async (_input?: unknown) => ({ ok: true, data: {} })),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@/app/actions/automations", () => ({ runCustomActionAction: (input: unknown) => mocks.runCustom(input) }));
vi.mock("sonner", () => ({ toast: { success: mocks.toastSuccess, error: mocks.toastError } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/tickets/ticket-refresh", () => ({ useTicketRefresh: () => vi.fn() }));
vi.mock("@/components/tickets/ticket-description-section", () => ({ TicketDescriptionSection: () => <div>Description</div> }));
vi.mock("@/components/tickets/ticket-discussion-tabs", () => ({ TicketDiscussionTabs: () => <div>Discussion</div> }));
vi.mock("@/components/tickets/ticket-header", () => ({ TicketHeader: () => <header>Ticket header</header> }));
vi.mock("@/components/tickets/ticket-fields", () => ({
  TicketFieldsClient: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/tickets/ticket-panel-details", () => ({ TicketPanelDetails: () => <div>Panel details</div> }));
vi.mock("@/components/tickets/ticket-relations-section", () => ({ TicketRelationsSection: () => <div>Relations</div> }));
vi.mock("@/components/tickets/ticket-attachments-section", () => ({ TicketAttachmentsCollapsible: () => <div>Attachments</div> }));
vi.mock("@/components/tickets/ticket-checklist-section", () => ({ TicketChecklistSection: () => <div>Checklist</div> }));
vi.mock("@/components/tickets/ticket-dev-section", () => ({ TicketDevSection: () => <div>Dev</div> }));
vi.mock("@/components/tickets/ticket-mentioned-in", () => ({ TicketMentionedIn: () => <div>Mentioned</div> }));
vi.mock("@/components/tickets/lightbox", () => ({ Lightbox: () => <div>Lightbox</div>, toLightboxItem: () => null }));
vi.mock("@/components/disclosure/collapsible-section", () => ({
  CollapsibleSection: ({ title }: { title: string }) => <div>{title}</div>,
  CollapsibleSectionGroup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/tickets/event-refs", () => ({ EVENT_WINDOW: 50 }));
vi.mock("@/components/tickets/ticket-activity", () => ({ activityFrom: () => null }));

const ticket = {
  id: "t1",
  key: "ENG-1",
  projectKey: "ENG",
  number: 1,
  title: "View me",
  status: "todo",
  statusName: "Todo",
  category: "todo",
  type: "task",
  typeName: "Task",
  typeColor: "task",
  typeParentRule: "none",
  priority: "medium",
  assignee: null,
  reporter: { id: "u1", name: "Owner" },
  labels: [],
  checklist: [],
  linked: [],
  children: [],
  events: [],
  watchers: [],
  watching: false,
  meeting: null,
  customFields: {},
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-02T00:00:00Z",
} as unknown as TicketDetail;

afterEach(() => cleanup());

const ui = (fullPage = false) =>
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TicketView
        ws="demo"
        workspaceId="00000000-0000-4000-8000-000000000010"
        aiEnabled={false}
        canEditChecklist
        canOverrideBlocked={false}
        ticket={ticket}
        descriptionContent="Hello"
        attachments={[]}
        people={[]}
        sprints={[]}
        labels={[]}
        parents={[]}
        mentionedIn={[]}
        worklogs={[]}
        statuses={[]}
        discussion={{ comments: [], members: [], viewerId: "u1", canModerate: false }}
        fullPage={fullPage}
      />
    </NextIntlClientProvider>,
  );

describe("TicketView", () => {
  it("renders the read-only panel with description and interactive discussion", () => {
    ui(false);
    expect(screen.getByText("Panel details")).toBeTruthy();
    expect(screen.getByText("Description")).toBeTruthy();
    expect(screen.getByText("Discussion")).toBeTruthy();
  });

  it("renders the full-page editable sections alongside the fields column", () => {
    ui(true);
    expect(screen.getByText("Checklist")).toBeTruthy();
    expect(screen.getByText("Relations")).toBeTruthy();
    expect(screen.getByText("Attachments")).toBeTruthy();
    expect(screen.getByText("Dev")).toBeTruthy();
    expect(screen.getByText("Mentioned")).toBeTruthy();
    expect(screen.getByText("Discussion")).toBeTruthy();
  });
});
