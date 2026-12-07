"use client";

import { PanelRightOpen, Plus } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { BulkActionBar } from "@/components/issues/bulk-action-bar";
import { type ChildIssue, ChildIssues } from "@/components/issues/child-issues";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { FieldRow } from "@/components/issues/field-row";
import { FilterBar, type FilterChip } from "@/components/issues/filter-bar";
import { InlineTitle } from "@/components/issues/inline-title";
import { IssueChip } from "@/components/issues/issue-chip";
import { IssuePanel, type PanelIssue } from "@/components/issues/issue-panel";
import { LinkIssueDialog } from "@/components/issues/link-issue-dialog";
import { LinkedIssues, type LinkGroup } from "@/components/issues/linked-issues";
import {
  AssigneePicker,
  DueDatePicker,
  EstimatePicker,
  LabelsPicker,
  ParentPicker,
  PriorityPicker,
  SprintPicker,
  StatusPicker,
  TypePicker,
} from "@/components/issues/pickers";
import { WatchButton, WatcherAvatars } from "@/components/issues/watch-button";
import { Button } from "@/components/ui/button";
import { formatIssueKey } from "@/lib/utils";
import { DEMO_LINK_ISSUES, DEMO_PEOPLE } from "./demo-issue-data";
import { IssuesShowcaseExtra } from "./issues-demos-extra";
import { Section } from "./section";

const [rafi, ana, kenji] = DEMO_PEOPLE;
const childIssues: ChildIssue[] = [
  {
    id: "ch1",
    projectKey: "ENG",
    number: 45,
    title: "Auto-advance the six OTP boxes",
    status: "done",
    type: "story",
    points: 3,
    assignee: rafi,
  },
  {
    id: "ch2",
    projectKey: "ENG",
    number: 46,
    title: "Support pasting a full code",
    status: "in_progress",
    type: "task",
    points: 2,
    assignee: ana,
  },
  { id: "ch3", projectKey: "ENG", number: 47, title: "Show a generic verification error", status: "todo", type: "bug", points: 1 },
];
const linkGroups: LinkGroup[] = [
  {
    relation: "blocks",
    issues: [{ id: "lk1", projectKey: "ENG", number: 41, title: "Rate limit the login code endpoint", status: "todo" }],
  },
  {
    relation: "relates to",
    issues: [{ id: "lk2", projectKey: "ENG", number: 44, title: "Recovery codes download is blank", status: "done" }],
  },
];
const filters: FilterChip[] = [
  { id: "mine", label: "Only my issues", active: true },
  { id: "open", label: "Open", active: true },
  { id: "urgent", label: "High priority" },
];

function PickerRow({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 text-xs text-muted-foreground">{name}</span>
      {children}
    </div>
  );
}

/** Every issue component rendered with compact, illustrative sample data. */
export default function IssuesShowcase() {
  const [watching, setWatching] = React.useState(false);
  const issue: PanelIssue = {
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

  return (
    <div className="flex flex-col">
      <Section title="Issue panel, inline title and field row">
        <div className="flex flex-wrap items-center gap-2">
          <IssuePanel
            issue={issue}
            trigger={
              <Button type="button" variant="secondary">
                <PanelRightOpen className="size-4" /> Open issue panel
              </Button>
            }
            onTitleChange={(title) => toast.success("Title updated", { description: title })}
            onFieldChange={(field, value) => toast.success(`Changed ${field}`, { description: String(value ?? "") })}
            onWatchToggle={setWatching}
            onBlockedOpen={() => toast.success("Open blockers")}
          >
            <ChildIssues issues={childIssues} onAdd={() => toast.success("Add child issue")} />
            <LinkedIssues groups={linkGroups} onAdd={() => toast.success("Link an issue")} />
          </IssuePanel>
          <InlineTitle
            value="Passwordless login with TOTP"
            onSave={(value) => toast.success("Saved", { description: value })}
            className="min-w-64"
          />
        </div>
        <div className="max-w-sm">
          <FieldRow label="Status">
            <StatusPicker defaultValue="todo" />
          </FieldRow>
          <FieldRow label="Assignee">
            <AssigneePicker defaultValue="u2" />
          </FieldRow>
        </div>
      </Section>

      <Section title="Field pickers">
        <div className="flex max-w-lg flex-col gap-2">
          <PickerRow name="Status">
            <StatusPicker defaultValue="in_progress" />
          </PickerRow>
          <PickerRow name="Assignee">
            <AssigneePicker defaultValue="u1" />
          </PickerRow>
          <PickerRow name="Priority">
            <PriorityPicker defaultValue="high" />
          </PickerRow>
          <PickerRow name="Type">
            <TypePicker defaultValue="story" />
          </PickerRow>
          <PickerRow name="Sprint">
            <SprintPicker defaultValue="s12" />
          </PickerRow>
          <PickerRow name="Estimate">
            <EstimatePicker defaultValue={5} />
          </PickerRow>
          <PickerRow name="Parent">
            <ParentPicker defaultValue="p1" />
          </PickerRow>
          <PickerRow name="Labels">
            <LabelsPicker defaultValue={["auth", "frontend"]} />
          </PickerRow>
          <PickerRow name="Due date">
            <DueDatePicker defaultValue="2026-12-18" />
          </PickerRow>
        </div>
      </Section>

      <Section title="Issue references and watching">
        <div className="flex flex-wrap items-center gap-3">
          <IssueChip
            projectKey="ENG"
            number={38}
            title="Six-box code input"
            status="in_progress"
            onClick={() => toast.success(`Open ${formatIssueKey("ENG", 38)}`)}
          />
          <IssueChip projectKey="ENG" number={44} title="Recovery codes download" status="done" />
          <BlockedBadge count={1} onOpen={() => toast.success("Open blockers")} />
          <BlockedBadge count={2} />
          <WatchButton watching={watching} count={3} onToggle={setWatching} />
          <WatcherAvatars watchers={[rafi, ana, kenji]} />
        </div>
      </Section>

      <Section title="Relations">
        <div className="flex max-w-2xl flex-col gap-5">
          <ChildIssues issues={childIssues} onAdd={() => toast.success("Add child issue")} />
          <LinkedIssues groups={linkGroups} onAdd={() => toast.success("Link an issue")} />
          <div>
            <LinkIssueDialog
              issues={DEMO_LINK_ISSUES}
              onLink={async (linked, relation) => {
                toast.success(`Linked ${formatIssueKey(linked.projectKey, linked.number)} as ${relation}`);
                return true;
              }}
            >
              <Button type="button" variant="secondary" size="sm">
                <Plus className="size-4" /> Link issue dialog
              </Button>
            </LinkIssueDialog>
          </div>
        </div>
      </Section>

      <Section title="Create, filter and bulk actions">
        <div className="flex flex-wrap items-center gap-2">
          <CreateIssueDialog onCreate={(draft) => toast.success("Issue created", { description: draft.title })}>
            <Button type="button">
              <Plus className="size-4" /> Create issue
            </Button>
          </CreateIssueDialog>
          <BulkActionBar
            selectedCount={3}
            onClear={() => toast.success("Selection cleared")}
            onDelete={() => toast.success("Delete selected")}
          />
        </div>
        <FilterBar
          filters={filters}
          savedFilters={[{ id: "f1", label: "My open issues" }]}
          onToggleFilter={(id) => toast.success(`Toggle ${id}`)}
        />
      </Section>

      <IssuesShowcaseExtra />
    </div>
  );
}
