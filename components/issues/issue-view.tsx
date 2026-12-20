"use client";

import { CheckSquare, Clock, GitBranch, Link2, Paperclip } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type MouseEvent as ReactMouseEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { runCustomActionAction } from "@/app/actions/automations";
import { toggleWatcherAction, updateIssueAction } from "@/app/actions/issues";
import { AddMenu } from "@/components/disclosure/add-menu";
import { useRevealed } from "@/components/disclosure/use-revealed";
import type { CommentData } from "@/components/issues/comment-item";
import { activityFrom } from "@/components/issues/issue-activity";
import { IssueAttachmentsSection } from "@/components/issues/issue-attachments-section";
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
import { WorklogsSection } from "@/components/issues/worklogs-section";
import type { EditorJson } from "@/components/wiki/editor-shell";
import type { ActionResult } from "@/lib/action-result";
import type { AttachmentView } from "@/lib/attachments/types";
import { createBranchCommand } from "@/lib/issues/branch-name";
import type { IssueDetail } from "@/lib/issues/types";
import type { WorklogView } from "@/lib/issues/worklogs";
import { formatIssueKey } from "@/lib/utils";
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
  };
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
}: Props) {
  const { comments, members, viewerId, canModerate, nextCursor, focus } = discussion;
  const t = useTranslations("issues");
  const te = useTranslations("enums");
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
  // Empty sections stay hidden; the one Add menu reveals or opens them. Nothing here is persisted.
  const revealed = useRevealed<"checklist">();
  const [childOpen, setChildOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const attachInputRef = useRef<HTMLInputElement>(null);
  const addItems = [
    {
      id: "checklist",
      label: t("addMenu.checklist"),
      icon: CheckSquare,
      onSelect: () => revealed.reveal("checklist"),
      hidden: !canEditChecklist || issue.checklist.length > 0 || revealed.isRevealed("checklist"),
    },
    { id: "child", label: t("addMenu.child"), icon: GitBranch, onSelect: () => setChildOpen(true) },
    { id: "link", label: t("addMenu.link"), icon: Link2, onSelect: () => setLinkOpen(true) },
    { id: "attachment", label: t("addMenu.attachment"), icon: Paperclip, onSelect: () => attachInputRef.current?.click() },
    { id: "worklog", label: t("addMenu.logTime"), icon: Clock, onSelect: () => setLogOpen(true) },
  ];
  const events = activityFrom(issue.events, people, locale, t, te);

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
    <div className="flex flex-col gap-4">
      <IssueHeader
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

      {/* Narrow screens: the fields people reach for most sit under the title. */}
      <div className="lg:hidden">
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
          compact
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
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
          <div>
            <AddMenu items={addItems} className="-ml-2 pointer-coarse:h-11" />
            <input
              ref={attachInputRef}
              type="file"
              multiple
              tabIndex={-1}
              aria-hidden="true"
              className="hidden"
              onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                if (files.length) uploads.add(files);
                event.target.value = "";
              }}
            />
          </div>
          <IssueChecklistSection
            workspaceId={workspaceId}
            issueKey={key}
            items={issue.checklist}
            canEdit={canEditChecklist}
            revealed={revealed.isRevealed("checklist")}
          />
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
          <IssueRelationsSection
            ws={ws}
            workspaceId={workspaceId}
            issue={issue}
            childOpen={childOpen}
            onChildOpenChange={setChildOpen}
            linkOpen={linkOpen}
            onLinkOpenChange={setLinkOpen}
          />
          <IssueDevSection links={devLinks} />
          <IssueAttachmentsSection attachments={attachments} uploads={uploads} viewerId={viewerId} canModerate={canModerate} />
          <WorklogsSection workspaceId={workspaceId} issueKey={key} worklogs={worklogs} logOpen={logOpen} onLogOpenChange={setLogOpen} />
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
            events={events}
          />
        </div>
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
        />
      </div>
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
