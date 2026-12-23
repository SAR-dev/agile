"use client";

import { CheckSquare, Clock } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type MouseEvent as ReactMouseEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { runCustomActionAction } from "@/app/actions/automations";
import { listActivityPageAction } from "@/app/actions/issue-activity";
import { toggleWatcherAction, updateIssueAction } from "@/app/actions/issues";
import { CollapsibleSection, CollapsibleSectionGroup } from "@/components/disclosure/collapsible-section";
import type { LoadOlderActivity } from "@/components/issues/activity-log";
import type { CommentData } from "@/components/issues/comment-item";
import { activityFrom } from "@/components/issues/issue-activity";
import { IssueAttachmentsCollapsible } from "@/components/issues/issue-attachments-section";
import { IssueChecklistSection } from "@/components/issues/issue-checklist-section";
import { IssueDescriptionSection } from "@/components/issues/issue-description-section";
import { IssueDevSection } from "@/components/issues/issue-dev-section";
import { IssueDiscussionTabs } from "@/components/issues/issue-discussion-tabs";
import { IssueHeader } from "@/components/issues/issue-header";
import { IssueMentionedIn } from "@/components/issues/issue-mentioned-in";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { IssueRelationsSection } from "@/components/issues/issue-relations-section";
import { Lightbox, toLightboxItem } from "@/components/issues/lightbox";
import type { MentionMember } from "@/components/issues/mention-popover";
import type { IssuePerson, LabelOption, ParentOption, SprintOption } from "@/components/issues/pickers/types";
import { useIssueDescriptionDraft } from "@/components/issues/use-issue-description-draft";
import { useIssueFileDrop } from "@/components/issues/use-issue-file-drop";
import { formatMinutes, WorklogsSection } from "@/components/issues/worklogs-section";
import type { EditorJson } from "@/components/wiki/editor-shell";
import type { ActionResult } from "@/lib/action-result";
import type { AttachmentView } from "@/lib/attachments/types";
import { createBranchCommand } from "@/lib/issues/branch-name";
import { EVENT_WINDOW } from "@/lib/issues/event-refs";
import type { IssueDetail } from "@/lib/issues/types";
import type { WorklogView } from "@/lib/issues/worklogs";
import { cn, formatIssueKey } from "@/lib/utils";
import { IssueFieldsClient } from "./issue-fields";

type Props = {
  ws: string;
  workspaceId: string;
  aiEnabled: boolean;
  canEditChecklist: boolean;
  canOverrideBlocked: boolean;
  issue: IssueDetail;
  descriptionContent: string | EditorJson;
  attachments: AttachmentView[];
  people: IssuePerson[];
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
  statuses: { key: string; name: string; category: "todo" | "doing" | "done" }[];
  types?: { key: string; name: string; color: string }[];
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
};

/**
 * Drops and pastes inside the description editor (or any field) belong to that
 * control, not to the page-level attachment target.
 */

/**
 * The issue view itself: header, description, related sections, discussion tabs and
 * field column. Rendered by the full page and by the side sheet, so both show the
 * same thing.
 */
export function IssueView({
  ws,
  workspaceId,
  aiEnabled,
  canEditChecklist,
  canOverrideBlocked,
  issue,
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
  statuses,
  types,
  fields,
  releases,
  components,
  discussion,
  fullPage = false,
}: Props) {
  const { comments, members, viewerId, canModerate, nextCursor, focus, closedCount, canCloseOwn, canCloseOthers, pinned, canPin } =
    discussion;
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const ts = useTranslations("sharedUi.checklist");
  const terr = useTranslations("errors");
  const locale = useLocale();
  const refresh = useIssueRefresh();
  const [watching, setWatching] = useState(issue.watching);
  const key = formatIssueKey(issue.projectKey, issue.number);
  const branchCommand = createBranchCommand(members.find((member) => member.id === viewerId) ?? null, key, issue.title);
  const description = useIssueDescriptionDraft({ issue, descriptionContent, workspaceId, issueKey: key });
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
  const { uploads, dropActive, onDragEnter, onDragOver, onDragLeave, onDrop } = useIssueFileDrop(issue.id);
  // The section group owns what is shown; only the checklist needs to know it is open (to focus its add field).
  const events = activityFrom(issue.events, people, locale, t, te);
  // A full window means older history may exist; the Activity tab pages it in from the server.
  const hasMoreEvents = issue.events.length >= EVENT_WINDOW;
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
  const [watchBusy, setWatchBusy] = useState(false);
  const saveTitle = async (title: string): Promise<boolean> => {
    try {
      const result = await updateIssueAction({ workspaceId, key, title });
      done(result, t("titleUpdated"));
      return result.ok;
    } catch {
      toast.error(terr("unexpected"));
      return false;
    }
  };
  const toggleWatch = () => {
    if (watchBusy) return;
    const next = !watching;
    setWatchBusy(true);
    setWatching(next);
    void toggleWatcherAction({ workspaceId, key })
      .then((result) => {
        if (!result.ok) {
          setWatching(!next);
          toast.error(result.error.message);
          return;
        }
        toast.success(next ? t("watchingIssue") : t("stoppedWatching"));
        refresh();
      })
      .catch(() => {
        setWatching(!next);
        toast.error(terr("unexpected"));
      })
      .finally(() => setWatchBusy(false));
  };

  return (
    <div className={cn("flex flex-col", fullPage ? "flex-1" : "gap-4")}>
      <IssueHeader
        className={fullPage ? "px-5 pt-5" : undefined}
        ws={ws}
        workspaceId={workspaceId}
        issue={issue}
        issueKey={key}
        watching={watching}
        watchDisabled={watchBusy}
        onToggleWatch={toggleWatch}
        customActions={customActions}
        onRunCustomAction={runCustomAction}
        onSaveTitle={saveTitle}
        branchCommand={branchCommand}
      />

      {/* One mount: the fields and the main column share a grid (see IssueFieldsClient). */}
      <IssueFieldsClient
        workspaceId={workspaceId}
        issue={issue}
        people={people}
        statuses={statuses}
        types={types}
        fields={fields}
        releases={(releases ?? []).filter((row) => row.state !== "archived" || row.id === issue.releaseId)}
        components={components}
        sprints={sprints}
        labels={labels}
        parents={parents}
        canOverrideBlocked={canOverrideBlocked}
        fullPage={fullPage}
      >
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a file drop target, not a control */}
        <div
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
            <IssueDescriptionSection
              workspaceId={workspaceId}
              issueKey={key}
              descriptionContent={descriptionContent}
              currentDescription={issue.description}
              editing={description.editing}
              dirty={description.dirty}
              saving={description.saving}
              draftStale={description.draftStale}
              aiEnabled={aiEnabled}
              onEdit={description.startEditing}
              onCancel={description.cancelDescription}
              onSave={description.saveDescription}
              onOverwriteDraft={description.overwriteDraft}
              onReady={description.handleEditorReady}
              onChange={description.handleEditorChange}
              onUploadImage={description.uploadDescriptionImage}
              onInsertAiDraft={description.insertAiDraft}
              onReplaceAiDraft={description.replaceAiDraft}
            />
          </div>
          <CollapsibleSectionGroup>
            <CollapsibleSection
              icon={CheckSquare}
              title={ts("title")}
              count={issue.checklist.length}
              meta={
                issue.checklist.length > 0 ? `${issue.checklist.filter((item) => item.done).length}/${issue.checklist.length}` : undefined
              }
              hasValues={issue.checklist.length > 0}
              canEdit={canEditChecklist}
              addLabel={canEditChecklist ? ts("add") : undefined}
            >
              {(_open, adding, close) => (
                <IssueChecklistSection
                  workspaceId={workspaceId}
                  issueKey={key}
                  items={issue.checklist}
                  canEdit={canEditChecklist}
                  focusAdd={adding}
                  adding={adding}
                  onCancel={close}
                />
              )}
            </CollapsibleSection>
            <IssueRelationsSection ws={ws} workspaceId={workspaceId} issue={issue} />
            <IssueAttachmentsCollapsible attachments={attachments} uploads={uploads} viewerId={viewerId} canModerate={canModerate} />
            <CollapsibleSection
              icon={Clock}
              title={t("timeTracking")}
              count={worklogs.length}
              meta={worklogs.length > 0 ? formatMinutes(worklogs.reduce((sum, entry) => sum + entry.minutes, 0)) : undefined}
              hasValues={worklogs.length > 0}
              addLabel={t("logTime")}
            >
              {(_open, adding, close) => (
                <WorklogsSection workspaceId={workspaceId} issueKey={key} worklogs={worklogs} adding={adding} onClose={close} />
              )}
            </CollapsibleSection>
          </CollapsibleSectionGroup>
          {issue.meeting ? (
            <p className="text-xs text-muted-foreground">
              <Link
                href={`/w/${ws}/meetings/${issue.meeting.id}`}
                className="text-primary-strong underline outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {issue.meeting.archived
                  ? t("fromMeetingArchived", { title: issue.meeting.title })
                  : t("fromMeeting", { title: issue.meeting.title })}
              </Link>
            </p>
          ) : null}
          <IssueDevSection links={devLinks} />
          <IssueMentionedIn ws={ws} pages={mentionedIn} />
          <IssueDiscussionTabs
            workspaceId={workspaceId}
            issueId={issue.id}
            issueKey={key}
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
            events={events}
            hasMoreEvents={hasMoreEvents}
            loadOlderEvents={loadOlderEvents}
          />
        </div>
      </IssueFieldsClient>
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
