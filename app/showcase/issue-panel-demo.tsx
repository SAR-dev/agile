"use client";

// Showcase fixture only. Real screens use `IssueSheet`, which loads live data.

import { Copy, ExternalLink, Link2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { setIssueStatusAction, toggleWatcherAction, updateIssueAction } from "@/app/actions/issues";
import type { ActivityEvent } from "@/components/issues/activity-log";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import type { ChildIssue } from "@/components/issues/child-issues";
import type { CommentData } from "@/components/issues/comment-item";
import { DiscussionTabs } from "@/components/issues/comment-thread";
import { FieldRow } from "@/components/issues/field-row";
import { InlineTitle } from "@/components/issues/inline-title";
import type { LinkGroup } from "@/components/issues/linked-issues";
import type { MentionMember } from "@/components/issues/mention-popover";
import { AssigneePicker, SprintPicker } from "@/components/issues/pickers/entity-pickers";
import { PriorityPicker, StatusPicker, TypePicker } from "@/components/issues/pickers/enum-pickers";
import { LabelsPicker } from "@/components/issues/pickers/labels-picker";
import type { IssuePerson, LabelOption, ParentOption, SprintOption } from "@/components/issues/pickers/types";
import { WatchButton } from "@/components/issues/watch-button";
import { Button } from "@/components/ui/button";
import { IssueKey, type IssueType, type Priority, TypeDot } from "@/components/ui/issue-meta";
import type { StatusKey } from "@/components/ui/lozenge";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { ActionResult } from "@/lib/action-result";
import { formatIssueKey } from "@/lib/utils";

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

type IssuePanelProps = {
  issue: PanelIssue;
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

/**
 * Showcase-only stand-in for the issue sheet: the real sheet is `IssueSheet`, which
 * loads live data and renders the shared `IssueView`.
 */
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
  const t = useTranslations("showcase.issuePanel");
  const ti = useTranslations("issues");
  const view = issue;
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
    toast.success(t("linkCopied"));
  };
  const copyKey = () => {
    void navigator.clipboard?.writeText(key);
    toast.success(t("issueKeyCopied"));
  };
  const changeField = (field: string, value: unknown) => {
    onFieldChange?.(field, value);
    if (!workspaceId) return toast.info(t("openFromWorkspace"));
    if (field === "status")
      return void setIssueStatusAction({ workspaceId, key, status: value }).then((result) => run(result, t("statusUpdated")));
    if (field === "labelIds")
      return void updateIssueAction({ workspaceId, key, labelIds: value }).then((result) => run(result, t("labelsUpdated")));
    void updateIssueAction({ workspaceId, key, [field]: value }).then((result) => run(result, t("issueUpdated")));
  };
  const toggleWatch = () => {
    const next = !watching;
    setWatching(next);
    onWatchToggle?.(next);
    if (!workspaceId) return toast.info(t("openFromWorkspace"));
    void toggleWatcherAction({ workspaceId, key }).then((result) => run(result, next ? t("watchingIssue") : t("stoppedWatching")));
  };
  const saveTitle = (title: string) => {
    onTitleChange?.(title);
    if (!workspaceId) return toast.info(t("openFromWorkspace"));
    void updateIssueAction({ workspaceId, key, title }).then((result) => run(result, t("titleUpdated")));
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
          <Button type="button" variant="secondary" size="icon-sm" aria-label={t("copyIssueLink")} onClick={copyLink}>
            <Link2 className="size-4" />
          </Button>
          <Button type="button" variant="secondary" size="icon-sm" aria-label={t("copyIssueKey")} onClick={copyKey}>
            <Copy className="size-4" />
          </Button>
          {ws ? (
            <Button asChild variant="ghost" size="icon-sm" aria-label={t("openFullIssue")}>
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
              <h3 className="text-sm font-semibold">{t("description")}</h3>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{view.description || t("noDescription")}</p>
            </section>
            <DiscussionTabs comments={comments} thread={threadProps} events={view.events ?? []} />
            {children}
          </div>
          <aside data-slot="issue-panel-fields" className="flex flex-col gap-0.5 md:border-l md:border-border md:pl-4">
            <h3 className="pb-2 text-[11px] font-semibold uppercase text-muted-foreground">{t("details")}</h3>
            <FieldRow label={ti("status")}>
              <StatusPicker value={view.status} onValueChange={(value) => changeField("status", value)} />
            </FieldRow>
            <FieldRow label={ti("assignee")}>
              <AssigneePicker
                users={people}
                value={view.assigneeId ?? ""}
                onValueChange={(value) => changeField("assigneeId", value || null)}
              />
            </FieldRow>
            <FieldRow label={ti("priority")}>
              <PriorityPicker value={view.priority} onValueChange={(value) => changeField("priority", value)} />
            </FieldRow>
            <FieldRow label={ti("sprint")}>
              <SprintPicker
                sprints={sprintOptions}
                value={view.sprintId ?? ""}
                onValueChange={(value) => changeField("sprintId", value || null)}
              />
            </FieldRow>
            <FieldRow label={ti("labelsField")}>
              <LabelsPicker labels={labelOptions} value={view.labelIds ?? []} onValueChange={(value) => changeField("labelIds", value)} />
            </FieldRow>
          </aside>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export { IssuePanel };
