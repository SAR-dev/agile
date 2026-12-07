"use client";

import { Copy, ExternalLink, Link2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type * as React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { setIssueStatusAction, toggleWatcherAction, updateIssueAction } from "@/app/actions/issues";
import { Button } from "@/components/ui/button";
import { IssueKey, type IssueType, type Priority, TypeDot } from "@/components/ui/issue-meta";
import type { StatusKey } from "@/components/ui/lozenge";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { ActionResult } from "@/lib/action-result";
import { formatDateTime } from "@/lib/format/date";
import type { IssueDetail } from "@/lib/issues/service";
import { formatIssueKey } from "@/lib/utils";
import type { ActivityEvent } from "./activity-log";
import { BlockedBadge } from "./blocked-badge";
import type { ChildIssue } from "./child-issues";
import { type CommentData, DiscussionTabs } from "./comment-item";
import { FieldRow } from "./field-row";
import { InlineTitle } from "./inline-title";
import type { LinkGroup } from "./linked-issues";
import type { MentionMember } from "./mention-popover";
import {
  AssigneePicker,
  type IssuePerson,
  type LabelOption,
  LabelsPicker,
  type ParentOption,
  PriorityPicker,
  type SprintOption,
  SprintPicker,
  StatusPicker,
  TypePicker,
  toIssueType,
  toPriority,
  toStatus,
} from "./pickers";
import { WatchButton } from "./watch-button";

export type PanelIssue = {
  projectKey: string;
  number: number;
  title: string;
  description?: string;
  type: IssueType;
  status: StatusKey;
  priority: Priority;
  assigneeId?: string | null;
  reporter?: IssuePerson;
  sprintId?: string | null;
  estimate?: number | null;
  labelIds?: string[];
  dueDate?: string | null;
  parentId?: string | null;
  parentKey?: string | null;
  watching?: boolean;
  watchers?: IssuePerson[];
  blockedBy?: number;
  createdAt?: string;
  updatedAt?: string;
  workspaceId?: string;
  ws?: string;
  children?: ChildIssue[];
  linked?: LinkGroup[];
  events?: ActivityEvent[];
  people?: IssuePerson[];
  sprints?: SprintOption[];
  labels?: LabelOption[];
  parents?: ParentOption[];
};

/** Convert a real IssueDetail into the serializable shape used by the sheet. */
export function panelFromDetail(
  detail: IssueDetail,
  options: { people?: IssuePerson[]; sprints?: SprintOption[]; labels?: LabelOption[]; parents?: ParentOption[] } = {},
): PanelIssue {
  const linked: LinkGroup[] = detail.linked.map((link) => ({
    relation: (link.type === "relates" ? "relates to" : link.type) as LinkGroup["relation"],
    issues: [
      {
        id: link.issue.id,
        projectKey: link.issue.projectKey,
        number: link.issue.number,
        title: link.issue.title,
        status: toStatus(link.issue.status),
      },
    ],
  }));
  return {
    projectKey: detail.projectKey,
    number: detail.number,
    title: detail.title,
    description: detail.description,
    type: toIssueType(detail.type),
    status: toStatus(detail.status),
    priority: toPriority(detail.priority),
    assigneeId: detail.assignee?.id ?? null,
    sprintId: undefined,
    estimate: detail.points,
    labelIds: detail.labels.map((label) => label.id),
    watching: detail.watching,
    watchers: detail.watchers,
    blockedBy: detail.blocked ? 1 : 0,
    children: detail.children.map((child) => ({
      id: child.id,
      projectKey: child.projectKey,
      number: child.number,
      title: child.title,
      status: toStatus(child.status),
      type: toIssueType(child.type),
    })),
    linked,
    events: detail.events.map((event) => ({
      id: event.id,
      actor: event.actor,
      action: event.type.replaceAll("_", " "),
      at: formatDateTime(event.createdAt),
    })),
    people: options.people,
    sprints: options.sprints,
    labels: options.labels ?? detail.labels.map(({ id, name }) => ({ id, name })),
    parents: options.parents,
  };
}

function isDetail(issue: PanelIssue | IssueDetail): issue is IssueDetail {
  return "assignee" in issue;
}

type IssuePanelProps = {
  issue: PanelIssue | IssueDetail;
  workspaceId?: string;
  ws?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  onClose?: () => void;
  trigger?: React.ReactNode;
  children?: React.ReactNode;
  onTitleChange?: (title: string) => void;
  onFieldChange?: (field: string, value: unknown) => void;
  onWatchToggle?: (watching: boolean) => void;
  onBlockedOpen?: () => void;
  discussion?: { comments: CommentData[]; members?: MentionMember[]; viewerId?: string; canModerate?: boolean };
};

/** Sheet at 60% with issue content on the left and its editable fields on the right. */
function IssuePanel({
  issue,
  workspaceId: workspaceIdProp,
  ws: wsProp,
  open,
  onOpenChange,
  onClose,
  trigger,
  children,
  onTitleChange,
  onFieldChange,
  onWatchToggle,
  onBlockedOpen,
  discussion,
}: IssuePanelProps) {
  const { comments, members = [], viewerId, canModerate = false } = discussion ?? {};
  const router = useRouter();
  const pathname = usePathname();
  const view: PanelIssue = isDetail(issue) ? panelFromDetail(issue) : issue;
  const [watching, setWatching] = useState(Boolean(view.watching));
  const key = formatIssueKey(view.projectKey, view.number);
  const ws = wsProp ?? view.ws ?? pathname.split("/")[2] ?? "";
  const workspaceId = workspaceIdProp ?? view.workspaceId ?? "";
  const threadProps = { workspaceId, issueKey: key, members, viewerId, canModerate };
  const people = view.people ?? [];
  const sprintOptions = view.sprints ?? [];
  const labelOptions = view.labels ?? [];
  const changeOpen = (next: boolean) => {
    if (!next) onClose?.();
    onOpenChange?.(next);
  };
  const run = (result: ActionResult<unknown>, message: string) => {
    if (!result.ok) return toast.error(result.error.message);
    toast.success(message);
    router.refresh();
  };
  const copyLink = () => {
    void navigator.clipboard?.writeText(window.location.href);
    toast.success("Link copied");
  };
  const copyKey = () => {
    void navigator.clipboard?.writeText(key);
    toast.success("Issue key copied");
  };
  const changeField = (field: string, value: unknown) => {
    onFieldChange?.(field, value);
    if (!workspaceId) return toast.info("Open this issue from a workspace to edit it");
    if (field === "status")
      return void setIssueStatusAction({ workspaceId, key, status: value }).then((result) => run(result, "Status updated"));
    if (field === "labelIds")
      return void updateIssueAction({ workspaceId, key, labelIds: value }).then((result) => run(result, "Labels updated"));
    void updateIssueAction({ workspaceId, key, [field]: value }).then((result) => run(result, "Issue updated"));
  };
  const toggleWatch = () => {
    const next = !watching;
    setWatching(next);
    onWatchToggle?.(next);
    if (!workspaceId) return toast.info("Open this issue from a workspace to edit it");
    void toggleWatcherAction({ workspaceId, key }).then((result) => run(result, next ? "Watching issue" : "Stopped watching"));
  };
  const saveTitle = (title: string) => {
    onTitleChange?.(title);
    if (!workspaceId) return toast.info("Open this issue from a workspace to edit it");
    void updateIssueAction({ workspaceId, key, title }).then((result) => run(result, "Title updated"));
  };

  return (
    <Sheet open={open ?? Boolean(onClose)} onOpenChange={changeOpen}>
      {trigger ? <SheetTrigger asChild>{trigger}</SheetTrigger> : null}
      <SheetContent data-slot="issue-panel" className="overflow-y-auto p-0 sm:max-w-[60%]">
        <SheetTitle className="sr-only">
          {key}: {view.title}
        </SheetTitle>
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-card px-5 py-3">
          <TypeDot type={view.type} />
          <IssueKey projectKey={view.projectKey} number={view.number} />
          {view.blockedBy ? <BlockedBadge count={view.blockedBy} onOpen={onBlockedOpen} /> : null}
          <div className="flex-1" />
          <WatchButton watching={watching} count={view.watchers?.length ?? 0} onToggle={toggleWatch} />
          <Button type="button" variant="secondary" size="icon-sm" aria-label="Copy issue link" onClick={copyLink}>
            <Link2 className="size-4" />
          </Button>
          <Button type="button" variant="secondary" size="icon-sm" aria-label="Copy issue key" onClick={copyKey}>
            <Copy className="size-4" />
          </Button>
          {ws ? (
            <Button asChild variant="ghost" size="icon-sm" aria-label="Open full issue page">
              <Link href={`/w/${ws}/issues/${key}`}>
                <ExternalLink className="size-4" />
              </Link>
            </Button>
          ) : null}
        </header>
        <div className="grid gap-6 p-5 md:grid-cols-[minmax(0,1fr)_220px]">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex items-start gap-2">
              <TypePicker value={view.type} onValueChange={(value) => changeField("type", value)} className="mt-1" />
              <InlineTitle value={view.title} onSave={saveTitle} className="flex-1" />
            </div>
            <section data-slot="issue-panel-description" className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Description</h3>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{view.description || "No description yet."}</p>
            </section>
            <DiscussionTabs comments={comments} thread={threadProps} events={view.events ?? []} />
            {children}
          </div>
          <aside data-slot="issue-panel-fields" className="flex flex-col gap-0.5 md:border-l md:border-border md:pl-4">
            <h3 className="pb-2 text-[11px] font-semibold uppercase text-muted-foreground">Details</h3>
            <FieldRow label="Status">
              <StatusPicker value={view.status} onValueChange={(value) => changeField("status", value)} />
            </FieldRow>
            <FieldRow label="Assignee">
              <AssigneePicker
                users={people}
                value={view.assigneeId ?? ""}
                onValueChange={(value) => changeField("assigneeId", value || null)}
              />
            </FieldRow>
            <FieldRow label="Priority">
              <PriorityPicker value={view.priority} onValueChange={(value) => changeField("priority", value)} />
            </FieldRow>
            <FieldRow label="Sprint">
              <SprintPicker
                sprints={sprintOptions}
                value={view.sprintId ?? ""}
                onValueChange={(value) => changeField("sprintId", value || null)}
              />
            </FieldRow>
            <FieldRow label="Labels">
              <LabelsPicker labels={labelOptions} value={view.labelIds ?? []} onValueChange={(value) => changeField("labelIds", value)} />
            </FieldRow>
          </aside>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export { IssuePanel };
