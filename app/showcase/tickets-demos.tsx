"use client";

import { PanelRightOpen, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { BlockedBadge } from "@/components/tickets/blocked-badge";
import { BulkActionBar } from "@/components/tickets/bulk-action-bar";
import { type ChildTicket, ChildTickets } from "@/components/tickets/child-tickets";
import { CreateTicketDialog } from "@/components/tickets/create-ticket-dialog";
import { CustomFieldInput } from "@/components/tickets/custom-field-input";
import { FieldRow } from "@/components/tickets/field-row";
import { FilterBar, type FilterChip } from "@/components/tickets/filter-bar";
import { InlineTitle } from "@/components/tickets/inline-title";
import { LinkTicketDialog } from "@/components/tickets/link-ticket-dialog";
import { LinkedTickets, type LinkGroup } from "@/components/tickets/linked-tickets";
import { DueDatePicker } from "@/components/tickets/pickers/due-date-picker";
import { AssigneePicker, ComponentPicker, ParentPicker, ReleasePicker, SprintPicker } from "@/components/tickets/pickers/entity-pickers";
import { EstimatePicker, PriorityPicker, StatusPicker, TypePicker } from "@/components/tickets/pickers/enum-pickers";
import { LabelsPicker } from "@/components/tickets/pickers/labels-picker";
import { TicketChip } from "@/components/tickets/ticket-chip";
import { WatchButton, WatcherAvatars } from "@/components/tickets/watch-button";
import { Button } from "@/components/ui/button";
import { formatTicketKey } from "@/lib/utils";
import { DEMO_LINK_TICKETS, DEMO_PEOPLE } from "./demo-ticket-data";
import { Section } from "./section";
import { type PanelTicket, TicketPanel } from "./ticket-panel-demo";
import { TicketsShowcaseExtra } from "./tickets-demos-extra";

const [rafi, ana, kenji] = DEMO_PEOPLE;
const childTickets: ChildTicket[] = [
  {
    id: "ch1",
    projectKey: "ENG",
    number: 45,
    title: "Auto-advance the six OTP boxes",
    status: "done",
    statusName: "Done",
    category: "done",
    type: "story",
    typeName: "Story",
    typeColor: "story",
    points: 3,
    assignee: rafi,
  },
  {
    id: "ch2",
    projectKey: "ENG",
    number: 46,
    title: "Support pasting a full code",
    status: "in_progress",
    statusName: "In progress",
    category: "doing",
    type: "task",
    typeName: "Task",
    typeColor: "task",
    points: 2,
    assignee: ana,
  },
  {
    id: "ch3",
    projectKey: "ENG",
    number: 47,
    title: "Show a generic verification error",
    status: "todo",
    statusName: "To do",
    category: "todo",
    type: "bug",
    typeName: "Bug",
    typeColor: "bug",
    points: 1,
  },
];
const linkGroups: LinkGroup[] = [
  {
    relation: "blocks",
    tickets: [
      {
        id: "lk1",
        projectKey: "ENG",
        number: 41,
        title: "Rate limit the login code endpoint",
        status: "todo",
        statusName: "To do",
        category: "todo",
      },
    ],
  },
  {
    relation: "relates to",
    tickets: [
      {
        id: "lk2",
        projectKey: "ENG",
        number: 44,
        title: "Recovery codes download is blank",
        status: "done",
        statusName: "Done",
        category: "done",
      },
    ],
  },
];

function PickerRow({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 text-xs text-muted-foreground">{name}</span>
      {children}
    </div>
  );
}

/** Every ticket component rendered with compact, illustrative sample data. */
export default function TicketsShowcase() {
  const t = useTranslations("showcase.tickets");
  const ti = useTranslations("tickets");
  const tip = useTranslations("ticketsPage");
  const [watching, setWatching] = React.useState(false);
  const ticket: PanelTicket = {
    projectKey: "ENG",
    number: 38,
    title: "Six-box code input with paste support and auto-advance",
    description: "Paste a full six-digit code into the first box. Each box accepts one digit and advances focus automatically.",
    type: "story",
    status: "in_progress",
    priority: "high",
    assigneeId: "u1",
    reporter: ana,
    sprintId: "s12",
    estimate: 5,
    labelIds: ["auth", "frontend"],
    dueDate: "2026-12-18",
    parentId: "p1",
    watching,
    watchers: [rafi, ana, kenji],
    blockedBy: 1,
    createdAt: "Oct 2",
    updatedAt: "2 hours ago",
  };

  const filters: FilterChip[] = [
    { id: "mine", label: tip("chipMine"), active: true },
    { id: "open", label: tip("chipOpen"), active: true },
    { id: "urgent", label: tip("chipHigh") },
  ];

  return (
    <div className="flex flex-col">
      <Section title={t("sectionPanel")} nav={t("sectionPanelNav")} group="tickets">
        <div className="flex flex-wrap items-center gap-2">
          <TicketPanel
            ticket={ticket}
            trigger={
              <Button type="button" variant="secondary">
                <PanelRightOpen className="size-4" /> {t("openTicketPanel")}
              </Button>
            }
            onTitleChange={(title) => toast.success(t("titleUpdated"), { description: title })}
            onFieldChange={(field, value) => toast.success(t("fieldChanged", { field }), { description: String(value ?? "") })}
            onWatchToggle={setWatching}
            onBlockedOpen={() => toast.success(t("openBlockers"))}
          >
            <ChildTickets tickets={childTickets} />
            <LinkedTickets groups={linkGroups} />
          </TicketPanel>
          <InlineTitle
            value="Passwordless login with TOTP"
            onSave={(value) => toast.success(t("saved"), { description: value })}
            className="min-w-64"
          />
        </div>
        <div className="max-w-sm">
          <FieldRow label={ti("status")}>
            <StatusPicker defaultValue="todo" />
          </FieldRow>
          <FieldRow label={ti("assignee")}>
            <AssigneePicker defaultValue="u2" />
          </FieldRow>
        </div>
      </Section>

      <Section title={t("sectionPickers")} group="tickets">
        <div className="flex max-w-lg flex-col gap-2">
          <PickerRow name={ti("status")}>
            <StatusPicker defaultValue="in_progress" />
          </PickerRow>
          <PickerRow name={ti("assignee")}>
            <AssigneePicker defaultValue="u1" />
          </PickerRow>
          <PickerRow name={ti("priority")}>
            <PriorityPicker defaultValue="high" />
          </PickerRow>
          <PickerRow name={ti("type")}>
            <TypePicker defaultValue="story" />
          </PickerRow>
          <PickerRow name={ti("sprint")}>
            <SprintPicker defaultValue="s12" />
          </PickerRow>
          <PickerRow name={ti("release")}>
            <ReleasePicker
              releases={[
                { id: "r1", name: "v1.0 Launch" },
                { id: "r2", name: "v1.1" },
              ]}
              defaultValue="r1"
            />
          </PickerRow>
          <PickerRow name={ti("component")}>
            <ComponentPicker
              components={[
                { id: "c1", name: "Onboarding" },
                { id: "c2", name: "Billing" },
              ]}
              defaultValue="c1"
            />
          </PickerRow>
          <PickerRow name={ti("estimate")}>
            <EstimatePicker defaultValue={5} />
          </PickerRow>
          <PickerRow name={ti("parent")}>
            <ParentPicker defaultValue="p1" />
          </PickerRow>
          <PickerRow name={ti("labelsField")}>
            <LabelsPicker defaultValue={["auth", "frontend"]} />
          </PickerRow>
          <PickerRow name={ti("dueDate")}>
            <DueDatePicker defaultValue="2026-12-18" />
          </PickerRow>
          <PickerRow name="Custom text">
            <CustomFieldInput
              field={{
                id: "f-text",
                key: "custom-text",
                label: "Custom text",
                kind: "text",
                required: false,
                options: null,
                rank: null,
                archived: false,
              }}
              value="Demo value"
              people={DEMO_PEOPLE}
              onChange={() => undefined}
            />
          </PickerRow>
          <PickerRow name="Custom number">
            <CustomFieldInput
              field={{
                id: "f-number",
                key: "custom-number",
                label: "Custom number",
                kind: "number",
                required: false,
                options: null,
                rank: null,
                archived: false,
              }}
              value={7}
              people={DEMO_PEOPLE}
              onChange={() => undefined}
            />
          </PickerRow>
          <PickerRow name="Custom select">
            <CustomFieldInput
              field={{
                id: "f-select",
                key: "custom-select",
                label: "Custom select",
                kind: "select",
                required: false,
                options: ["Low", "High"],
                rank: null,
                archived: false,
              }}
              value="Low"
              people={DEMO_PEOPLE}
              onChange={() => undefined}
            />
          </PickerRow>
          <PickerRow name="Custom checkbox">
            <CustomFieldInput
              field={{
                id: "f-check",
                key: "custom-check",
                label: "Custom checkbox",
                kind: "checkbox",
                required: false,
                options: null,
                rank: null,
                archived: false,
              }}
              value
              people={DEMO_PEOPLE}
              onChange={() => undefined}
            />
          </PickerRow>
          <PickerRow name="Custom date">
            <CustomFieldInput
              field={{
                id: "f-date",
                key: "custom-date",
                label: "Custom date",
                kind: "date",
                required: false,
                options: null,
                rank: null,
                archived: false,
              }}
              value="2026-12-24"
              people={DEMO_PEOPLE}
              onChange={() => undefined}
            />
          </PickerRow>
          <PickerRow name="Custom user">
            <CustomFieldInput
              field={{
                id: "f-user",
                key: "custom-user",
                label: "Custom user",
                kind: "user",
                required: false,
                options: null,
                rank: null,
                archived: false,
              }}
              value="u1"
              people={DEMO_PEOPLE}
              onChange={() => undefined}
            />
          </PickerRow>
        </div>
      </Section>

      <Section title={t("sectionReferences")} nav={t("sectionReferencesNav")} group="tickets">
        <div className="flex flex-wrap items-center gap-3">
          <TicketChip
            projectKey="ENG"
            number={38}
            title={t("chipSixBox")}
            category="doing"
            statusName="In progress"
            className="transition-none hover:bg-card"
            onClick={() => toast.success(t("openKey", { key: formatTicketKey("ENG", 38) }))}
          />
          <TicketChip
            projectKey="ENG"
            number={44}
            title={t("chipRecoveryCodes")}
            category="done"
            statusName="Done"
            className="transition-none hover:bg-card"
          />
          <BlockedBadge count={1} className="transition-none hover:bg-transparent" onOpen={() => toast.success(t("openBlockers"))} />
          <BlockedBadge count={2} className="transition-none hover:bg-transparent" />
          <WatchButton
            watching={watching}
            count={3}
            onToggle={setWatching}
            className={watching ? "transition-none hover:bg-primary-subtle" : "transition-none hover:bg-card"}
          />
          <WatcherAvatars watchers={[rafi, ana, kenji]} />
        </div>
      </Section>

      <Section title={t("sectionRelations")} group="tickets">
        <div className="flex max-w-2xl flex-col gap-5">
          <ChildTickets tickets={childTickets} />
          <LinkedTickets groups={linkGroups} />
          <div>
            <LinkTicketDialog
              tickets={DEMO_LINK_TICKETS}
              onLink={async (linked, relation) => {
                toast.success(t("linkedAs", { key: formatTicketKey(linked.projectKey, linked.number), relation }));
                return true;
              }}
            >
              <Button type="button" variant="secondary" size="sm">
                <Plus className="size-4" /> {t("linkTicketDialog")}
              </Button>
            </LinkTicketDialog>
          </div>
        </div>
      </Section>

      <Section title={t("sectionCreateFilterBulk")} nav={t("sectionCreateFilterBulkNav")} group="tickets">
        <div className="flex flex-wrap items-center gap-2">
          <CreateTicketDialog onCreate={(draft) => toast.success(t("ticketCreated"), { description: draft.title })}>
            <Button type="button">
              <Plus className="size-4" /> {ti("createTicket")}
            </Button>
          </CreateTicketDialog>
          <BulkActionBar
            selectedCount={3}
            onClear={() => toast.success(t("selectionCleared"))}
            onDelete={() => toast.success(t("deleteSelected"))}
          />
        </div>
        <FilterBar
          filters={filters}
          savedFilters={[{ id: "f1", label: tip("savedMine") }]}
          onToggleFilter={(id) => toast.success(t("toggle", { id }))}
        />
      </Section>

      <TicketsShowcaseExtra />
    </div>
  );
}
