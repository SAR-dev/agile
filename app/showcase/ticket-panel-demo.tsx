"use client";

// Showcase fixture only. Real screens use `TicketSheet`, which loads live data.

import { Copy, ExternalLink, Link2 } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { useState } from "react";
import { toast } from "sonner";
import { setTicketStatusAction, toggleWatcherAction, updateTicketAction } from "@/app/actions/tickets";
import type { ActivityEvent } from "@/components/tickets/activity-log";
import { BlockedBadge } from "@/components/tickets/blocked-badge";
import type { ChildTicket } from "@/components/tickets/child-tickets";
import type { CommentData } from "@/components/tickets/comment-item";
import { DiscussionTabs } from "@/components/tickets/comment-thread";
import { FieldRow } from "@/components/tickets/field-row";
import { InlineTitle } from "@/components/tickets/inline-title";
import type { LinkGroup } from "@/components/tickets/linked-tickets";
import type { MentionMember } from "@/components/tickets/mention-popover";
import { AssigneePicker, SprintPicker } from "@/components/tickets/pickers/entity-pickers";
import { PriorityPicker, StatusPicker, TypePicker } from "@/components/tickets/pickers/enum-pickers";
import { LabelsPicker } from "@/components/tickets/pickers/labels-picker";
import type { LabelOption, ParentOption, SprintOption, TicketPerson } from "@/components/tickets/pickers/types";
import { WatchButton } from "@/components/tickets/watch-button";
import { Button } from "@/components/ui/button";
import type { StatusKey } from "@/components/ui/lozenge";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { type Priority, TicketKey, type TicketType, TypeDot } from "@/components/ui/ticket-meta";
import type { ActionResult } from "@/lib/action-result";
import { formatTicketKey } from "@/lib/utils";

export type PanelTicket = {
  projectKey: string;
  number: number;
  title: string;
  description?: string;
  type: TicketType;
  status: StatusKey;
  priority: Priority;
  assigneeId?: string | null;
  reporter?: TicketPerson;
  sprintId?: string | null;
  estimate?: number | null;
  labelIds?: string[];
  dueDate?: string | null;
  parentId?: string | null;
  parentKey?: string | null;
  watching?: boolean;
  watchers?: TicketPerson[];
  blockedBy?: number;
  createdAt?: string;
  updatedAt?: string;
  workspaceId?: string;
  ws?: string;
  children?: ChildTicket[];
  linked?: LinkGroup[];
  events?: ActivityEvent[];
  people?: TicketPerson[];
  sprints?: SprintOption[];
  labels?: LabelOption[];
  parents?: ParentOption[];
};

type TicketPanelProps = {
  ticket: PanelTicket;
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
 * Showcase-only stand-in for the ticket sheet: the real sheet is `TicketSheet`, which
 * loads live data and renders the shared `TicketView`.
 */
function TicketPanel({
  ticket,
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
}: TicketPanelProps) {
  const { comments, members = [], viewerId, canModerate = false } = discussion ?? {};
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("showcase.ticketPanel");
  const ti = useTranslations("tickets");
  const view = ticket;
  const [watching, setWatching] = useState(Boolean(view.watching));
  const key = formatTicketKey(view.projectKey, view.number);
  const ws = wsProp ?? view.ws ?? pathname.split("/")[2] ?? "";
  const workspaceId = workspaceIdProp ?? view.workspaceId ?? "";
  const threadProps = { workspaceId, ticketKey: key, members, viewerId, canModerate };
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
    toast.success(t("ticketKeyCopied"));
  };
  const changeField = (field: string, value: unknown) => {
    onFieldChange?.(field, value);
    if (!workspaceId) return toast.info(t("openFromWorkspace"));
    if (field === "status")
      return void setTicketStatusAction({ workspaceId, key, status: value }).then((result) => run(result, t("statusUpdated")));
    if (field === "labelIds")
      return void updateTicketAction({ workspaceId, key, labelIds: value }).then((result) => run(result, t("labelsUpdated")));
    void updateTicketAction({ workspaceId, key, [field]: value }).then((result) => run(result, t("ticketUpdated")));
  };
  const toggleWatch = () => {
    const next = !watching;
    setWatching(next);
    onWatchToggle?.(next);
    if (!workspaceId) return toast.info(t("openFromWorkspace"));
    void toggleWatcherAction({ workspaceId, key }).then((result) => run(result, next ? t("watchingTicket") : t("stoppedWatching")));
  };
  const saveTitle = (title: string) => {
    onTitleChange?.(title);
    if (!workspaceId) return toast.info(t("openFromWorkspace"));
    void updateTicketAction({ workspaceId, key, title }).then((result) => run(result, t("titleUpdated")));
  };

  return (
    <Sheet open={open ?? Boolean(onClose)} onOpenChange={changeOpen}>
      {trigger ? <SheetTrigger asChild>{trigger}</SheetTrigger> : null}
      <SheetContent data-slot="ticket-panel" className="overflow-y-auto p-0 sm:max-w-[60%]">
        <SheetTitle className="sr-only">
          {key}: {view.title}
        </SheetTitle>
        <header className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-border bg-card px-5 py-3">
          <TypeDot type={view.type} />
          <TicketKey projectKey={view.projectKey} number={view.number} />
          {view.blockedBy ? <BlockedBadge count={view.blockedBy} onOpen={onBlockedOpen} /> : null}
          <div className="flex-1" />
          <WatchButton watching={watching} count={view.watchers?.length ?? 0} onToggle={toggleWatch} />
          <Button type="button" variant="secondary" size="icon-sm" aria-label={t("copyTicketLink")} onClick={copyLink}>
            <Link2 className="size-4" />
          </Button>
          <Button type="button" variant="secondary" size="icon-sm" aria-label={t("copyTicketKey")} onClick={copyKey}>
            <Copy className="size-4" />
          </Button>
          {ws ? (
            <Button asChild variant="ghost" size="icon-sm" aria-label={t("openFullTicket")}>
              <Link href={`/w/${ws}/tickets/${key}`}>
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
            <section data-slot="ticket-panel-description" className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">{t("description")}</h3>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{view.description || t("noDescription")}</p>
            </section>
            <DiscussionTabs comments={comments} thread={threadProps} events={view.events ?? []} />
            {children}
          </div>
          <aside data-slot="ticket-panel-fields" className="flex flex-col gap-0.5 md:border-l md:border-border md:pl-4">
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

export { TicketPanel };
