"use client";

import { Copy, Link2 } from "lucide-react";
import type * as React from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IssueKey, type IssueType, type Priority, TypeDot } from "@/components/ui/issue-meta";
import type { StatusKey } from "@/components/ui/lozenge";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn, formatIssueKey } from "@/lib/utils";
import { BlockedBadge } from "./blocked-badge";
import { FieldRow } from "./field-row";
import { InlineTitle } from "./inline-title";
import {
  AssigneePicker,
  DEMO_LABELS,
  DEMO_PARENTS,
  DEMO_PEOPLE,
  DEMO_SPRINTS,
  DueDatePicker,
  EstimatePicker,
  type IssuePerson,
  LabelsPicker,
  ParentPicker,
  PriorityPicker,
  SprintPicker,
  StatusPicker,
  TypePicker,
} from "./pickers";
import { WatchButton, WatcherAvatars } from "./watch-button";

export type PanelIssue = {
  projectKey: string;
  number: number;
  title: string;
  description?: string;
  type: IssueType;
  status: StatusKey;
  priority: Priority;
  assigneeId?: string;
  reporter?: IssuePerson;
  sprintId?: string;
  estimate?: number;
  labelIds?: string[];
  dueDate?: string;
  parentId?: string;
  watching?: boolean;
  watchers?: IssuePerson[];
  blockedBy?: number;
  createdAt?: string;
  updatedAt?: string;
};

type IssuePanelProps = {
  issue: PanelIssue;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  trigger?: React.ReactNode;
  children?: React.ReactNode;
  onTitleChange?: (title: string) => void;
  onFieldChange?: (field: string, value: unknown) => void;
  onWatchToggle?: (watching: boolean) => void;
  onBlockedOpen?: () => void;
  className?: string;
};

/** Sheet with the issue content on the left and its editable fields on the right. */
function IssuePanel({
  issue,
  open,
  onOpenChange,
  trigger,
  children,
  onTitleChange,
  onFieldChange,
  onWatchToggle,
  onBlockedOpen,
  className,
}: IssuePanelProps) {
  const key = formatIssueKey(issue.projectKey, issue.number);
  const assignee = DEMO_PEOPLE.find((person) => person.id === issue.assigneeId);
  const watchers = issue.watchers ?? [];
  const copyKey = () => {
    void navigator.clipboard?.writeText(key);
    toast.success("Issue key copied");
  };
  const copyLink = () => {
    void navigator.clipboard?.writeText(window.location.href);
    toast.success("Link copied");
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {trigger ? <SheetTrigger asChild>{trigger}</SheetTrigger> : null}
      <SheetContent data-slot="issue-panel" className={cn("overflow-y-auto p-0 sm:max-w-[60%]", className)}>
        <SheetTitle className="sr-only">
          {key}: {issue.title}
        </SheetTitle>
        <SheetDescription className="sr-only">Issue details, fields and discussion.</SheetDescription>
        <header
          data-slot="issue-panel-header"
          className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-card px-5 py-3"
        >
          <TypeDot type={issue.type} />
          <IssueKey projectKey={issue.projectKey} number={issue.number} />
          {issue.blockedBy ? <BlockedBadge count={issue.blockedBy} onOpen={onBlockedOpen} /> : null}
          <div className="flex-1" />
          <WatchButton watching={issue.watching} count={watchers.length} onToggle={onWatchToggle} />
          <Button type="button" variant="secondary" size="icon-sm" aria-label="Copy issue link" onClick={copyLink}>
            <Link2 className="size-4" />
          </Button>
          <Button type="button" variant="secondary" size="icon-sm" aria-label="Copy issue key" onClick={copyKey}>
            <Copy className="size-4" />
          </Button>
        </header>
        <div className="grid gap-6 p-5 md:grid-cols-[minmax(0,1fr)_220px]">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex items-start gap-2">
              <TypePicker value={issue.type} onValueChange={(value) => onFieldChange?.("type", value)} className="mt-1" />
              <InlineTitle value={issue.title} onSave={onTitleChange} className="flex-1" />
            </div>
            <section data-slot="issue-panel-description" className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Description</h3>
              <p className="text-sm text-muted-foreground whitespace-pre-wrap">{issue.description || "No description yet."}</p>
            </section>
            {children}
          </div>
          <aside data-slot="issue-panel-fields" className="flex flex-col gap-0.5 md:border-l md:border-border md:pl-4">
            <h3 className="pb-2 text-[11px] font-semibold uppercase text-muted-foreground">Details</h3>
            <FieldRow label="Status">
              <StatusPicker value={issue.status} onValueChange={(value) => onFieldChange?.("status", value)} />
            </FieldRow>
            <FieldRow label="Assignee">
              <AssigneePicker
                users={DEMO_PEOPLE}
                value={issue.assigneeId}
                onValueChange={(value) => onFieldChange?.("assigneeId", value)}
              />
            </FieldRow>
            <FieldRow label="Reporter" inset>
              {issue.reporter ? (
                <span className="flex min-w-0 items-center gap-1.5 text-sm">
                  <UserAvatar id={issue.reporter.id} name={issue.reporter.name} src={issue.reporter.avatarUrl} className="size-5" />
                  <span className="truncate">{issue.reporter.name}</span>
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">None</span>
              )}
            </FieldRow>
            <FieldRow label="Priority">
              <PriorityPicker value={issue.priority} onValueChange={(value) => onFieldChange?.("priority", value)} />
            </FieldRow>
            <FieldRow label="Sprint">
              <SprintPicker sprints={DEMO_SPRINTS} value={issue.sprintId} onValueChange={(value) => onFieldChange?.("sprintId", value)} />
            </FieldRow>
            <FieldRow label="Estimate">
              <EstimatePicker value={issue.estimate} onValueChange={(value) => onFieldChange?.("estimate", value)} />
            </FieldRow>
            <FieldRow label="Labels">
              <LabelsPicker labels={DEMO_LABELS} value={issue.labelIds} onValueChange={(value) => onFieldChange?.("labelIds", value)} />
            </FieldRow>
            <FieldRow label="Due date">
              <DueDatePicker value={issue.dueDate} onValueChange={(value) => onFieldChange?.("dueDate", value)} />
            </FieldRow>
            <FieldRow label="Parent">
              <ParentPicker parents={DEMO_PARENTS} value={issue.parentId} onValueChange={(value) => onFieldChange?.("parentId", value)} />
            </FieldRow>
            <FieldRow label="Watchers" inset>
              <WatcherAvatars watchers={watchers} />
              <span className="text-xs text-muted-foreground">{watchers.length}</span>
            </FieldRow>
            <FieldRow label="Created" inset>
              <span className="text-xs text-muted-foreground">{issue.createdAt ?? "—"}</span>
            </FieldRow>
            <FieldRow label="Updated" inset>
              <span className="text-xs text-muted-foreground">{issue.updatedAt ?? "—"}</span>
            </FieldRow>
            {assignee ? <p className="pt-2 text-xs text-muted-foreground">Assigned to {assignee.name}</p> : null}
          </aside>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export { IssuePanel };
