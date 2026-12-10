"use client";

import type { Editor } from "@tiptap/react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { assistIssueDescriptionAction } from "@/app/actions/ai";
import { toggleWatcherAction, updateIssueAction } from "@/app/actions/issues";
import type { CommentData } from "@/components/issues/comment-item";
import { activityFrom } from "@/components/issues/issue-activity";
import { IssueAttachmentsSection } from "@/components/issues/issue-attachments-section";
import { IssueDiscussionTabs } from "@/components/issues/issue-discussion-tabs";
import { IssueHeader } from "@/components/issues/issue-header";
import { IssueMentionedIn } from "@/components/issues/issue-mentioned-in";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { IssueRelationsSection } from "@/components/issues/issue-relations-section";
import type { MentionMember } from "@/components/issues/mention-popover";
import type { IssuePerson, LabelOption, ParentOption, SprintOption } from "@/components/issues/pickers";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useUploadQueue } from "@/components/uploads/upload-queue";
import type { EditorJson } from "@/components/wiki/editor-shell";
import type { ActionResult } from "@/lib/action-result";
import type { AttachmentView } from "@/lib/attachments/service";
import { namedCopy, screenshotFileName, uploadIssueFile } from "@/lib/attachments/upload-client";
import { isEditorTarget } from "@/lib/client/is-typing-target";
import { draftParagraphs } from "@/lib/editor/draft";
import { plainEditorJson } from "@/lib/editor/plain-json";
import { clearDescriptionDraft, readDescriptionDraft, saveDescriptionDraft } from "@/lib/issues/description";
import type { IssueDetail } from "@/lib/issues/service";
import { onEditRequest } from "@/lib/shortcuts";
import { formatIssueKey } from "@/lib/utils";
import { IssueFieldsClient } from "./issue-fields";

/** A draft saved before versions existed has no known base; this never matches, so it always asks. */
const UNKNOWN_BASE = "1970-01-01T00:00:00.000Z";

const AiAssistDialog = dynamic(() => import("@/components/ai/ai-assist-dialog").then((module) => module.AiAssistDialog), {
  ssr: false,
});

const DescriptionEditor = dynamic(() => import("@/components/wiki/editor-shell").then((module) => module.EditorShell), {
  ssr: false,
  loading: () => <Skeleton className="h-40 w-full rounded-lg border border-border" />,
});

type Props = {
  ws: string;
  workspaceId: string;
  aiEnabled: boolean;
  issue: IssueDetail;
  descriptionContent: string | EditorJson;
  attachments: AttachmentView[];
  people: IssuePerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  parents: ParentOption[];
  mentionedIn: { pageId: string; spaceKey: string; title: string }[];
  discussion: { comments: CommentData[]; members: MentionMember[]; viewerId: string; canModerate: boolean };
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
  issue,
  descriptionContent,
  attachments,
  people,
  sprints,
  labels,
  parents,
  mentionedIn,
  discussion,
}: Props) {
  const { comments, members, viewerId, canModerate } = discussion;
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const locale = useLocale();
  const refresh = useIssueRefresh();
  const editorRef = useRef<Editor | null>(null);
  const leavingRef = useRef(false);
  const draftTimerRef = useRef<number | null>(null);
  const [watching, setWatching] = useState(issue.watching);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState(false);
  // The issue version this description edit started from. It is what a save is checked
  // against, so a restored draft is compared with the version it was written on.
  const baseUpdatedAtRef = useRef(issue.updatedAt);
  // True when a restored draft was written on an older version of the issue.
  const [draftStale, setDraftStale] = useState(false);
  const [saving, setSaving] = useState(false);
  const uploads = useUploadQueue({ issueId: issue.id });
  const uploadsRef = useRef(uploads);
  uploadsRef.current = uploads;
  const [aiDialog, setAiDialog] = useState<{ open: boolean; currentText: string }>({ open: false, currentText: "" });
  const key = formatIssueKey(issue.projectKey, issue.number);
  const events = activityFrom(issue.events, people, locale, t, te);
  // The beforeunload listener should not re-subscribe on every render just because
  // the translator identity changes; it reads the latest message from this ref.
  const leaveConfirmRef = useRef(t("leaveConfirm"));
  leaveConfirmRef.current = t("leaveConfirm");

  // While there are no unsaved changes the edit base follows the server version
  // (after a reload). It only ever moves forward: right after one's own save the base is
  // the version that save returned, and the sheet may still hold the older copy until its
  // reload lands. Once the text is dirty it stays put.
  useEffect(() => {
    if (!dirty && issue.updatedAt > baseUpdatedAtRef.current) baseUpdatedAtRef.current = issue.updatedAt;
  }, [dirty, issue.updatedAt]);

  // Global `E` shortcut: open the description for editing and put the caret in it.
  useEffect(
    () =>
      onEditRequest(() => {
        setEditing(true);
        window.requestAnimationFrame(() => editorRef.current?.commands.focus("end"));
      }),
    [],
  );

  // Leaving with unsaved text must never be silent: the browser asks on tab close,
  // and in-app links ask before they navigate away from this issue.
  useEffect(() => {
    if (!dirty) {
      leavingRef.current = false;
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onClick = (event: MouseEvent) => {
      if (leavingRef.current) return;
      const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]");
      const href = anchor?.getAttribute("href");
      if (!href || href.startsWith("#")) return;
      if (!window.confirm(leaveConfirmRef.current)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      leavingRef.current = true;
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);

  const done = (result: ActionResult<unknown>, message: string) => {
    if (!result.ok) return toast.error(result.error.message);
    toast.success(message);
    refresh();
  };
  const saveTitle = (title: string) => {
    void updateIssueAction({ workspaceId, key, title }).then((result) => done(result, t("titleUpdated")));
  };
  const toggleWatch = () => {
    const next = !watching;
    setWatching(next);
    void toggleWatcherAction({ workspaceId, key }).then((result) => {
      if (!result.ok) {
        setWatching(!next);
        toast.error(result.error.message);
        return;
      }
      toast.success(next ? t("watchingIssue") : t("stoppedWatching"));
      refresh();
    });
  };
  const saveDescription = async () => {
    const editor = editorRef.current;
    if (!editor || saving) return;
    // TipTap nodes can carry non-plain values; the server validator expects a
    // JSON document, so normalise through JSON before crossing the action boundary.
    const descriptionJson = plainEditorJson(editor);
    setSaving(true);
    // `expectedUpdatedAt` turns a lost update into a conflict that keeps this text.
    const result = await updateIssueAction({
      workspaceId,
      key,
      description: editor.getText(),
      descriptionJson,
      expectedUpdatedAt: baseUpdatedAtRef.current,
    });
    setSaving(false);
    if (!result.ok) {
      // Deliberately do not clear `dirty`: the user's wording is still on screen.
      // Say what was wrong with the description instead of a bare "Invalid input".
      toast.error(result.error.fields?.descriptionJson ?? result.error.message);
      return;
    }
    // The save returns the new version: a second save before the reload finishes must
    // be checked against it, not against the copy the sheet still holds.
    baseUpdatedAtRef.current = result.data.updatedAt;
    setDirty(false);
    setDraftStale(false);
    clearDescriptionDraft(issue.id);
    setEditing(false);
    toast.success(t("descriptionSaved"));
    refresh();
  };
  const cancelDescription = () => {
    const editor = editorRef.current;
    if (editor) editor.commands.setContent(descriptionContent, { emitUpdate: false });
    clearDescriptionDraft(issue.id);
    baseUpdatedAtRef.current = issue.updatedAt;
    setDraftStale(false);
    setDirty(false);
    setEditing(false);
  };

  // A finished upload means the stored list is stale; refresh once per new file.
  const uploadedCount = uploads.done.length;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;
  useEffect(() => {
    if (uploadedCount > 0) refreshRef.current();
  }, [uploadedCount]);

  const [dropActive, setDropActive] = useState(false);
  const dropDepth = useRef(0);

  const onDrop = (event: React.DragEvent) => {
    dropDepth.current = 0;
    setDropActive(false); // always clear the overlay
    if (event.defaultPrevented) return; // a child (the attachment box) already took the files
    const files = event.dataTransfer?.files;
    if (!files?.length || isEditorTarget(event.target)) return;
    event.preventDefault();
    uploadsRef.current.add(files);
  };

  // A screenshot pasted anywhere on the issue lands in the attachments, named.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (isEditorTarget(event.target)) return;
      const images = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
      if (images.length === 0) return;
      event.preventDefault();
      uploadsRef.current.add(images.map((file, index) => namedCopy(file, screenshotFileName(new Date(Date.now() + index)))));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const insertAiDraft = (text: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.chain().focus().insertContent(draftParagraphs(text)).run();
  };

  const replaceAiDraft = (text: string) => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.commands.setContent({ type: "doc", content: draftParagraphs(text) });
  };

  return (
    <div className="flex flex-col gap-4">
      <IssueHeader
        ws={ws}
        workspaceId={workspaceId}
        issue={issue}
        issueKey={key}
        watching={watching}
        onToggleWatch={toggleWatch}
        onSaveTitle={saveTitle}
      />

      {/* Narrow screens: the fields people reach for most sit under the title. */}
      <div className="lg:hidden">
        <IssueFieldsClient
          workspaceId={workspaceId}
          issue={issue}
          people={people}
          sprints={sprints}
          labels={labels}
          parents={parents}
          compact
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a file drop target, not a control */}
        <div
          className="relative flex min-w-0 flex-col gap-5"
          onDragEnter={(event) => {
            if (!event.dataTransfer?.types.includes("Files") || isEditorTarget(event.target)) return;
            event.preventDefault();
            dropDepth.current += 1;
            setDropActive(true);
          }}
          onDragOver={(event) => {
            if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
          }}
          onDragLeave={() => {
            dropDepth.current = Math.max(0, dropDepth.current - 1);
            if (dropDepth.current === 0) setDropActive(false);
          }}
          onDrop={onDrop}
        >
          {dropActive ? (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary-subtle/70">
              <span className="text-sm font-medium text-primary-strong">{t("dropToAttach", { key })}</span>
            </div>
          ) : null}
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{t("description")}</h2>
              {editing ? (
                <div className="flex items-center gap-2">
                  <span className="hidden text-xs text-muted-foreground sm:inline">{t("descriptionSaveHint")}</span>
                  <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={cancelDescription}>
                    {t("cancel")}
                  </Button>
                  <Button type="button" size="sm" disabled={!dirty || saving} onClick={() => void saveDescription()}>
                    {saving ? t("saving") : t("save")}
                  </Button>
                </div>
              ) : (
                <Button type="button" size="sm" variant="secondary" onClick={() => setEditing(true)}>
                  {t("edit")}
                </Button>
              )}
            </div>
            {draftStale && editing ? (
              <div role="alert" className="flex flex-col gap-2 rounded-lg border border-border bg-muted p-3 text-sm">
                <p>{t("staleDraft")}</p>
                {issue.description ? (
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">{t("showCurrentDescription")}</summary>
                    <p className="mt-1 whitespace-pre-wrap text-xs">{issue.description}</p>
                  </details>
                ) : null}
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="secondary" onClick={cancelDescription}>
                    {t("discardDraft")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      // A deliberate choice: the draft now replaces the current version on Save.
                      baseUpdatedAtRef.current = issue.updatedAt;
                      setDraftStale(false);
                    }}
                  >
                    {t("overwriteDraft")}
                  </Button>
                </div>
              </div>
            ) : null}
            <Suspense fallback={<Skeleton className="h-40 w-full rounded-lg border border-border" />}>
              <DescriptionEditor
                content={descriptionContent}
                editable={editing}
                placeholder={t("descriptionEmptyPlaceholder")}
                onSave={() => {
                  if (dirty && !saving) void saveDescription();
                }}
                onReady={(editor) => {
                  editorRef.current = editor;
                  const draft = readDescriptionDraft(issue.id);
                  if (draft && JSON.stringify(draft.doc) !== JSON.stringify(descriptionContent)) {
                    editor.commands.setContent(draft.doc, { emitUpdate: false });
                    setEditing(true);
                    setDirty(true);
                    if (draft.baseUpdatedAt === issue.updatedAt) {
                      baseUpdatedAtRef.current = issue.updatedAt;
                      toast.info(t("draftRestored"));
                    } else {
                      // Keep the draft against the version it was written on, so saving it
                      // hits the conflict check instead of silently replacing a newer edit.
                      baseUpdatedAtRef.current = draft.baseUpdatedAt ?? UNKNOWN_BASE;
                      setDraftStale(true);
                      toast.warning(t("draftStaleToast"));
                    }
                  }
                }}
                onChange={() => {
                  setDirty(true);
                  const editor = editorRef.current;
                  if (!editor) return;
                  if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current);
                  const base = baseUpdatedAtRef.current;
                  draftTimerRef.current = window.setTimeout(() => saveDescriptionDraft(issue.id, editor.getJSON(), base), 400);
                }}
                onUploadImage={(file) =>
                  uploadIssueFile(issue.id, namedCopy(file, screenshotFileName(new Date())))
                    .then((view) => view.downloadUrl)
                    .catch((error) => {
                      toast.error(error instanceof Error ? error.message : t("imageUploadFailed"));
                      return null;
                    })
                }
                ai={aiEnabled ? { enabled: true, onGenerate: (currentText) => setAiDialog({ open: true, currentText }) } : undefined}
              />
            </Suspense>
          </section>
          <AiAssistDialog
            currentText={aiDialog.currentText}
            open={aiDialog.open}
            onOpenChange={(open) => setAiDialog((current) => ({ ...current, open }))}
            onInsert={insertAiDraft}
            onReplace={replaceAiDraft}
            request={({ currentText, instruction }) =>
              assistIssueDescriptionAction({
                workspaceId,
                issueKey: key,
                currentText: currentText || undefined,
                instruction: instruction || undefined,
              })
            }
          />
          <IssueRelationsSection ws={ws} workspaceId={workspaceId} issue={issue} />
          <IssueAttachmentsSection attachments={attachments} uploads={uploads} viewerId={viewerId} canModerate={canModerate} />
          <IssueMentionedIn ws={ws} pages={mentionedIn} />
          <IssueDiscussionTabs
            workspaceId={workspaceId}
            issueId={issue.id}
            issueKey={key}
            comments={comments}
            members={members}
            viewerId={viewerId}
            canModerate={canModerate}
            events={events}
          />
        </div>
        <IssueFieldsClient workspaceId={workspaceId} issue={issue} people={people} sprints={sprints} labels={labels} parents={parents} />
      </div>
    </div>
  );
}
