"use client";

import { CheckSquare, Clock } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type MouseEvent as ReactMouseEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { runCustomActionAction } from "@/app/actions/automations";
import { listActivityPageAction } from "@/app/actions/ticket-activity";
import { updateTicketAction } from "@/app/actions/tickets";
import { CollapsibleSection, CollapsibleSectionGroup } from "@/components/disclosure/collapsible-section";
import type { LoadOlderActivity } from "@/components/tickets/activity-log";
import type { CommentData } from "@/components/tickets/comment-item";
import { Lightbox, toLightboxItem } from "@/components/tickets/lightbox";
import type { MentionMember } from "@/components/tickets/mention-popover";
import type { LabelOption, ParentOption, SprintOption, TicketPerson } from "@/components/tickets/pickers/types";
import { activityFrom } from "@/components/tickets/ticket-activity";
import { TicketAttachmentsCollapsible } from "@/components/tickets/ticket-attachments-section";
import { TicketChecklistSection } from "@/components/tickets/ticket-checklist-section";
import { TicketDescriptionSection } from "@/components/tickets/ticket-description-section";
import { TicketDevSection } from "@/components/tickets/ticket-dev-section";
import { TicketDiscussionTabs } from "@/components/tickets/ticket-discussion-tabs";
import { TicketHeader } from "@/components/tickets/ticket-header";
import { TicketMentionedIn } from "@/components/tickets/ticket-mentioned-in";
import { TicketPanelDetails } from "@/components/tickets/ticket-panel-details";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import { TicketRelationsSection } from "@/components/tickets/ticket-relations-section";
import { TicketWatchControl } from "@/components/tickets/ticket-watch-control";
import { useTicketDescriptionDraft } from "@/components/tickets/use-ticket-description-draft";
import { useTicketFileDrop } from "@/components/tickets/use-ticket-file-drop";
import { formatMinutes, WorklogsSection } from "@/components/tickets/worklogs-section";
import type { EditorJson } from "@/components/wiki/editor-shell";
import type { ActionResult } from "@/lib/action-result";
import type { AttachmentView } from "@/lib/attachments/types";
import { createBranchCommand } from "@/lib/tickets/branch-name";
import { EVENT_WINDOW } from "@/lib/tickets/event-refs";
import type { TicketDetail } from "@/lib/tickets/types";
import type { WorklogView } from "@/lib/tickets/worklogs";
import { cn, formatTicketKey } from "@/lib/utils";
import { TicketFieldsClient } from "./ticket-fields";

type Props = {
  ws: string;
  workspaceId: string;
  aiEnabled: boolean;
  canEditChecklist: boolean;
  canOverrideBlocked: boolean;
  ticket: TicketDetail;
  descriptionContent: string | EditorJson;
  attachments: AttachmentView[];
  people: TicketPerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  parents: ParentOption[];
  mentionedIn: { pageId: string; spaceKey: string; title: string }[];
  worklogs: WorklogView[];
  customActions?: { id: string; name: string }[];
  reactionEmojis?: string[];
  /** Per-comment file limit from the admin upload settings (0 = unlimited). */
  commentMaxFiles?: number;
  devLinks?: import("@/lib/devlinks/service").DevLinkView[];
  gitBranchTargets?: { id: string; label: string }[];
  statuses: { key: string; name: string; category: "todo" | "doing" | "done" }[];
  types?: { key: string; name: string; color: string }[];
  transitions?: import("@/lib/workspaces/transition-rules").TransitionRule[];
  fields?: import("@/lib/projects/fields").ProjectFieldView[];
  releases?: import("@/lib/projects/releases").ReleaseView[];
  components?: import("@/lib/projects/components").ComponentView[];
  discussion: {
    comments: CommentData[];
    members: MentionMember[];
    viewerId: string;
    canModerate: boolean;
    nextCursor?: string | null;
    focus?: import("@/lib/comments/types").CommentFocus | null;
    closedCount?: number;
    canCloseOwn?: boolean;
    canCloseOthers?: boolean;
    pinned?: CommentData | null;
    canPin?: boolean;
  };
  /** Set by the full page: edge-to-edge layout with a resizable details column. */
  fullPage?: boolean;
  /** Side panel header node that receives the ticket actions. */
  actionsSlot?: HTMLElement | null;
};

/**
 * Drops and pastes inside the description editor (or any field) belong to that
 * control, not to the page-level attachment target.
 */

/**
 * The ticket view itself: header, description, related sections, discussion tabs and
 * field column. The full page gets editable fields; the docked panel gets read-only
 * detail rows while keeping the discussion interactive.
 */
export function TicketView({
  ws,
  workspaceId,
  aiEnabled,
  canEditChecklist,
  canOverrideBlocked,
  ticket,
  descriptionContent,
  attachments,
  people,
  sprints,
  labels,
  parents,
  mentionedIn,
  worklogs,
  customActions = [],
  reactionEmojis,
  commentMaxFiles,
  devLinks = [],
  gitBranchTargets = [],
  statuses,
  transitions,
  types,
  fields,
  releases,
  components,
  discussion,
  fullPage = false,
  actionsSlot,
}: Props) {
  const { comments, members, viewerId, canModerate, nextCursor, focus, closedCount, canCloseOwn, canCloseOthers, pinned, canPin } =
    discussion;
  const t = useTranslations("tickets");
  const te = useTranslations("enums");
  const ts = useTranslations("sharedUi.checklist");
  const terr = useTranslations("errors");
  const locale = useLocale();
  const refresh = useTicketRefresh();
  const key = formatTicketKey(ticket.projectKey, ticket.number);
  const branchCommand = createBranchCommand(members.find((member) => member.id === viewerId) ?? null, key, ticket.title);
  const description = useTicketDescriptionDraft({ ticket, descriptionContent, workspaceId, ticketKey: key });
  const [descLightboxIndex, setDescLightboxIndex] = useState<number | null>(null);
  const descImageItems = attachments.filter((file) => file.kind === "image").map(toLightboxItem);
  const onDescriptionImageClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (description.editing) return;
    const img = (event.target as HTMLElement).closest("img");
    if (!img) return;
    const id = /\/api\/attachments\/([0-9a-fA-F-]{36})\//.exec(img.src)?.[1];
    const index = id ? descImageItems.findIndex((item) => item.id === id) : -1;
    if (index >= 0) {
      event.preventDefault();
      setDescLightboxIndex(index);
    }
  };
  const { uploads, dropActive, onDragEnter, onDragOver, onDragLeave, onDrop } = useTicketFileDrop(ticket.id);
  // The section group owns what is shown; only the checklist needs to know it is open (to focus its add field).
  const events = activityFrom(ticket.events, people, locale, t, te);
  // A full window means older history may exist; the Activity tab pages it in from the server.
  const hasMoreEvents = ticket.events.length >= EVENT_WINDOW;
  const loadOlderEvents: LoadOlderActivity = async (before) => {
    const result = await listActivityPageAction({ workspaceId, key, before });
    if (!result.ok) throw new Error(result.error.message);
    return { events: activityFrom(result.data.events, people, locale, t, te), hasMore: result.data.hasMore };
  };

  const done = (result: ActionResult<unknown>, message: string) => {
    if (!result.ok) return toast.error(result.error.message);
    toast.success(message);
    refresh();
  };
  const customActionBusyRef = useRef(false);
  const runCustomAction = async (ruleId: string) => {
    if (customActionBusyRef.current) return;
    customActionBusyRef.current = true;
    const action = customActions.find((candidate) => candidate.id === ruleId);
    try {
      const result = await runCustomActionAction({ workspaceId, key, ruleId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("customActionDone", { name: action?.name ?? ruleId }));
      refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      customActionBusyRef.current = false;
    }
  };
  const saveTitle = async (title: string): Promise<boolean> => {
    try {
      const result = await updateTicketAction({ workspaceId, key, title });
      done(result, t("titleUpdated"));
      return result.ok;
    } catch {
      toast.error(terr("unexpected"));
      return false;
    }
  };
  const mainColumn = (
    // biome-ignore lint/a11y/noStaticElementInteractions: a file drop target, not a control
    <div
      data-slot="ticket-main-column"
      className="relative flex min-w-0 flex-col gap-5"
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {dropActive ? (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary-subtle/70">
          <span className="text-sm font-medium text-primary-strong">{t("dropToAttach", { key })}</span>
        </div>
      ) : null}
      <div onClickCapture={onDescriptionImageClick}>
        <TicketDescriptionSection
          workspaceId={workspaceId}
          ticketKey={key}
          descriptionContent={descriptionContent}
          currentDescription={ticket.description}
          editing={description.editing}
          dirty={description.dirty}
          saving={description.saving}
          draftStale={description.draftStale}
          aiEnabled={aiEnabled}
          readOnly={!fullPage}
          onEdit={description.startEditing}
          onCancel={description.cancelDescription}
          onSave={description.saveDescription}
          onOverwriteDraft={description.overwriteDraft}
          onReady={description.handleEditorReady}
          onChange={description.handleEditorChange}
          onUploadImage={description.uploadDescriptionImage}
          onImageRedacted={description.redactDescriptionImage}
          onInsertAiDraft={description.insertAiDraft}
          onReplaceAiDraft={description.replaceAiDraft}
        />
      </div>
      {fullPage ? (
        <>
          <CollapsibleSectionGroup compact={!fullPage}>
            <CollapsibleSection
              icon={CheckSquare}
              title={ts("title")}
              count={ticket.checklist.length}
              meta={
                ticket.checklist.length > 0
                  ? `${ticket.checklist.filter((item) => item.done).length}/${ticket.checklist.length}`
                  : undefined
              }
              hasValues={ticket.checklist.length > 0}
              canEdit={canEditChecklist}
              addLabel={canEditChecklist ? ts("add") : undefined}
            >
              {(_open, adding, close) => (
                <TicketChecklistSection
                  workspaceId={workspaceId}
                  ticketKey={key}
                  items={ticket.checklist}
                  canEdit={canEditChecklist}
                  focusAdd={adding}
                  adding={adding}
                  onCancel={close}
                />
              )}
            </CollapsibleSection>
            <TicketRelationsSection
              ws={ws}
              workspaceId={workspaceId}
              ticket={ticket}
              parent={parents.find((entry) => formatTicketKey(entry.projectKey, entry.number) === ticket.parentKey)}
              parents={parents}
              canEdit={canEditChecklist}
            />
            <TicketAttachmentsCollapsible attachments={attachments} uploads={uploads} viewerId={viewerId} canModerate={canModerate} />
            <CollapsibleSection
              icon={Clock}
              title={t("timeTracking")}
              count={worklogs.length}
              meta={worklogs.length > 0 ? formatMinutes(worklogs.reduce((sum, entry) => sum + entry.minutes, 0)) : undefined}
              hasValues={worklogs.length > 0}
              addLabel={t("logTime")}
            >
              {(_open, adding, close) => (
                <WorklogsSection workspaceId={workspaceId} ticketKey={key} worklogs={worklogs} adding={adding} onClose={close} />
              )}
            </CollapsibleSection>
          </CollapsibleSectionGroup>
          {ticket.meeting ? (
            <p className="text-xs text-muted-foreground">
              <Link
                href={`/w/${ws}/meetings/${ticket.meeting.id}`}
                className="text-primary-strong underline outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {ticket.meeting.archived
                  ? t("fromMeetingArchived", { title: ticket.meeting.title })
                  : t("fromMeeting", { title: ticket.meeting.title })}
              </Link>
            </p>
          ) : null}
          <TicketDevSection links={devLinks} workspaceId={workspaceId} ticketKey={key} canEdit={canEditChecklist} />
          <TicketMentionedIn ws={ws} pages={mentionedIn} />
        </>
      ) : (
        <TicketPanelDetails ws={ws} ticket={ticket} fields={fields} attachments={attachments} mentionedIn={mentionedIn} />
      )}
      <TicketDiscussionTabs
        workspaceId={workspaceId}
        ticketId={ticket.id}
        ticketKey={key}
        comments={comments}
        members={members}
        viewerId={viewerId}
        canModerate={canModerate}
        reactionEmojis={reactionEmojis}
        maxFiles={commentMaxFiles}
        nextCursor={nextCursor}
        focus={focus}
        closedCount={closedCount}
        canCloseOwn={canCloseOwn}
        canCloseOthers={canCloseOthers}
        pinned={pinned}
        canPin={canPin}
        canComment={canCloseOwn}
        events={events}
        hasMoreEvents={hasMoreEvents}
        loadOlderEvents={loadOlderEvents}
      />
    </div>
  );

  return (
    <div className={cn("flex flex-col", fullPage ? "flex-1" : "gap-4")}>
      <TicketHeader
        className={fullPage ? "px-5 pt-5" : undefined}
        ws={ws}
        workspaceId={workspaceId}
        ticket={ticket}
        ticketKey={key}
        panel={!fullPage}
        actionsSlot={actionsSlot}
        watchControl={
          <TicketWatchControl
            workspaceId={workspaceId}
            ticketKey={key}
            initialWatching={ticket.watching}
            initialWatchers={ticket.watchers}
            people={people}
            viewerId={viewerId}
            compact={!fullPage}
          />
        }
        customActions={customActions}
        onRunCustomAction={runCustomAction}
        onSaveTitle={saveTitle}
        branchCommand={branchCommand}
        gitBranchTargets={gitBranchTargets}
        parents={parents}
        // The same `ticket:edit` check that gates the checklist.
        canEdit={canEditChecklist}
        readOnlyTitle={!fullPage}
      />
      {fullPage ? (
        <TicketFieldsClient
          workspaceId={workspaceId}
          ticket={ticket}
          people={people}
          currentUserId={discussion.viewerId}
          statuses={statuses}
          transitions={transitions}
          types={types}
          fields={fields}
          releases={(releases ?? []).filter((row) => row.state !== "archived" || row.id === ticket.releaseId)}
          components={components}
          sprints={sprints}
          labels={labels}
          parents={parents}
          canOverrideBlocked={canOverrideBlocked}
          fullPage
          panel={false}
        >
          {mainColumn}
        </TicketFieldsClient>
      ) : (
        mainColumn
      )}
      {descImageItems.length > 0 ? (
        <Lightbox
          items={descImageItems}
          index={descLightboxIndex ?? 0}
          onIndexChange={setDescLightboxIndex}
          open={descLightboxIndex !== null}
          onOpenChange={(open) => !open && setDescLightboxIndex(null)}
        />
      ) : null}
    </div>
  );
}
