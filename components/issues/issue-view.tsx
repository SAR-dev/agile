"use client";

import type { Editor } from "@tiptap/react";
import { BookOpen, Copy, Link2, MoreHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { assistIssueDescriptionAction } from "@/app/actions/ai";
import { deleteAttachmentAction } from "@/app/actions/attachments";
import {
  archiveIssueAction,
  createIssueLinkAction,
  removeIssueLinkAction,
  searchLinkableIssuesAction,
  toggleWatcherAction,
  updateIssueAction,
} from "@/app/actions/issues";
import { type ActivityEvent, ActivityLog } from "@/components/issues/activity-log";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/issues/attachments";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { type ChildIssue, ChildIssues } from "@/components/issues/child-issues";
import { type CommentData, CommentThread } from "@/components/issues/comment-item";
import { CreateIssueDialog } from "@/components/issues/create-issue-dialog";
import { InlineTitle } from "@/components/issues/inline-title";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { Lightbox, type LightboxItem } from "@/components/issues/lightbox";
import { LinkIssueDialog } from "@/components/issues/link-issue-dialog";
import { type IssueRelation, LinkedIssues, type LinkGroup } from "@/components/issues/linked-issues";
import type { MentionMember } from "@/components/issues/mention-popover";
import {
  type IssuePerson,
  type LabelOption,
  type ParentOption,
  type SprintOption,
  toIssueType,
  toStatus,
} from "@/components/issues/pickers";
import { WatchButton } from "@/components/issues/watch-button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UploadList, useUploadQueue } from "@/components/uploads/upload-queue";
import type { EditorJson } from "@/components/wiki/editor-shell";
import type { ActionResult } from "@/lib/action-result";
import type { AttachmentView } from "@/lib/attachments/service";
import { namedCopy, screenshotFileName, uploadIssueFile } from "@/lib/attachments/upload-client";
import { draftParagraphs } from "@/lib/editor/draft";
import { formatDateTime } from "@/lib/format/date";
import { clearDescriptionDraft, readDescriptionDraft, saveDescriptionDraft } from "@/lib/issues/description";
import type { IssueDetail, IssueEvent } from "@/lib/issues/service";
import { onEditRequest } from "@/lib/shortcuts";
import { cn, formatIssueKey } from "@/lib/utils";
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

type IssuesTranslator = ReturnType<typeof useTranslations<"issues">>;
type EnumsTranslator = ReturnType<typeof useTranslations<"enums">>;

const FIELD_LABEL_KEYS = {
  title: "fieldTitle",
  type: "fieldType",
  priority: "fieldPriority",
  status: "fieldStatus",
  assigneeId: "fieldAssignee",
  sprintId: "fieldSprint",
  parentId: "fieldParent",
  dueDate: "fieldDueDate",
  estimate: "fieldEstimate",
  description: "fieldDescription",
} as const;
type FieldLabelKey = (typeof FIELD_LABEL_KEYS)[keyof typeof FIELD_LABEL_KEYS];

/** A payload value as a person's name, a translated enum word, or "none". */
function describeValue(value: unknown, people: { id: string; name: string }[], t: IssuesTranslator, te: EnumsTranslator): string {
  if (value === null || value === undefined || value === "") return t("valueNone");
  if (typeof value === "string") {
    const person = people.find((entry) => entry.id === value);
    if (person) return person.name;
    // A bare UUID has no name here; never show the raw id in the timeline.
    if (value.length === 36 && value.includes("-")) return t("valueSomeone");
    const enumLabels: Record<string, string> = {
      todo: te("issueStatus.todo"),
      in_progress: te("issueStatus.in_progress"),
      done: te("issueStatus.done"),
      highest: te("priority.highest"),
      high: te("priority.high"),
      medium: te("priority.medium"),
      low: te("priority.low"),
      lowest: te("priority.lowest"),
      story: te("issueType.story"),
      bug: te("issueType.bug"),
      task: te("issueType.task"),
      epic: te("issueType.epic"),
      subtask: te("issueType.subtask"),
    };
    const enumLabel = enumLabels[value];
    if (enumLabel) return enumLabel;
    const words = value.replaceAll("_", " ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  }
  if (typeof value === "boolean") return value ? t("valueYes") : t("valueNo");
  return String(value);
}

/** "changed priority from Medium to High", not "field changed". */
function activityFrom(
  events: IssueEvent[],
  people: { id: string; name: string }[],
  locale: string,
  t: IssuesTranslator,
  te: EnumsTranslator,
): ActivityEvent[] {
  return events.map((event) => {
    const payload = event.payload ?? {};
    const issueKey = typeof payload.issueKey === "string" ? payload.issueKey : null;
    const field = typeof payload.field === "string" ? payload.field : null;
    const from = "from" in payload ? payload.from : undefined;
    const to = "to" in payload ? payload.to : undefined;

    let action: string;
    if (event.type === "link_added") action = t("activityLinked", { key: issueKey ?? t("activityAnIssue") });
    else if (event.type === "link_removed") action = t("activityUnlinked", { key: issueKey ?? t("activityAnIssue") });
    else if ((event.type === "field_changed" || event.type === "status_changed") && field) {
      const labelKey: FieldLabelKey | undefined = FIELD_LABEL_KEYS[field as keyof typeof FIELD_LABEL_KEYS];
      const label = labelKey ? t(labelKey) : field.replaceAll("_", " ");
      const before = describeValue(from, people, t, te);
      const after = describeValue(to, people, t, te);
      action =
        from !== undefined && to !== undefined
          ? t("activityChangedFromTo", { field: label, from: before, to: after })
          : t("activityChangedField", { field: label });
    } else if (event.type === "attachment_added" && typeof payload.filename === "string") {
      action = t("activityAttached", { name: payload.filename });
    } else if (event.type === "label_added") action = t("activityAddedLabel");
    else if (event.type === "label_removed") action = t("activityRemovedLabel");
    else if (event.type === "created") action = t("activityCreatedIssue");
    else if (event.type === "assigned") action = t("activityChangedAssignee");
    else action = event.type.replaceAll("_", " ");

    return { id: event.id, actor: event.actor, action, at: formatDateTime(event.createdAt, locale) };
  });
}

/**
 * Drops and pastes inside the description editor (or any field) belong to that
 * control, not to the page-level attachment target.
 */
function inEditor(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("[contenteditable='true'], textarea, input"));
}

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
  const router = useRouter();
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
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [childOpen, setChildOpen] = useState(false);
  const uploads = useUploadQueue({ issueId: issue.id });
  const uploadsRef = useRef(uploads);
  uploadsRef.current = uploads;
  const [deleteTarget, setDeleteTarget] = useState<Attachment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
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
  const copy = (value: string, message: string) => {
    void navigator.clipboard?.writeText(value);
    toast.success(message);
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
    const descriptionJson = JSON.parse(JSON.stringify(editor.getJSON())) as Record<string, unknown>;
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
  const archiveIssue = async () => {
    const result = await archiveIssueAction({ workspaceId, key });
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("issueArchived"));
    router.push(`/w/${ws}/p/${issue.projectKey}/issues`);
  };

  const attachmentList: Attachment[] = attachments.map((view) => ({
    id: view.id,
    name: view.name,
    size: view.sizeBytes,
    kind: view.kind,
    uploadedBy: view.uploadedBy,
    uploadedAt: formatDateTime(view.createdAt, locale),
    previewUrl: view.downloadUrl,
  }));
  const lightboxItems: LightboxItem[] = attachmentList
    .filter((attachment) => attachment.kind === "image")
    .map((attachment) => ({
      id: attachment.id,
      name: attachment.name,
      kind: attachment.kind,
      previewUrl: attachment.previewUrl,
      size: attachment.size,
    }));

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
    if (!files?.length || inEditor(event.target)) return;
    event.preventDefault();
    uploadsRef.current.add(files);
  };

  // A screenshot pasted anywhere on the issue lands in the attachments, named.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (inEditor(event.target)) return;
      const images = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
      if (images.length === 0) return;
      event.preventDefault();
      uploadsRef.current.add(images.map((file, index) => namedCopy(file, screenshotFileName(new Date(Date.now() + index)))));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const canDeleteAttachment = (attachment: Attachment) => attachment.uploadedBy.id === viewerId || canModerate;
  const openPreview = (attachment: Attachment) => {
    const index = lightboxItems.findIndex((item) => item.id === attachment.id);
    if (index >= 0) setLightboxIndex(index);
    else if (attachment.previewUrl) window.open(attachment.previewUrl, "_blank", "noopener");
  };
  const removeAttachment = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    setDeleting(true);
    const result = await deleteAttachmentAction({ attachmentId: target.id });
    setDeleting(false);
    if (!result.ok) return toast.error(result.error.message);
    toast.success(t("attachmentDeleted"));
    refresh();
  };

  const children: ChildIssue[] = issue.children.map((child) => ({
    id: child.id,
    projectKey: child.projectKey,
    number: child.number,
    title: child.title,
    status: toStatus(child.status),
    type: toIssueType(child.type),
    points: child.points ?? undefined,
    assignee: child.assignee ?? undefined,
  }));
  const groups: LinkGroup[] = [];
  for (const link of issue.linked) {
    const relation = link.type === "relates" ? "relates to" : link.type;
    const group = groups.find((item) => item.relation === relation) ?? { relation: relation as LinkGroup["relation"], issues: [] };
    const linked = link.issue;
    group.issues.push({
      id: linked.id,
      projectKey: linked.projectKey,
      number: linked.number,
      title: linked.title,
      status: toStatus(linked.status),
    });
    if (!groups.includes(group)) groups.push(group);
  }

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
      <header className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <TypeDot type={toIssueType(issue.type)} />
        <IssueKey projectKey={issue.projectKey} number={issue.number} />
        <BlockedBadge count={issue.blocked ? 1 : 0} />
        <InlineTitle value={issue.title} onSave={saveTitle} className="min-w-56 flex-1" heading />
        <WatchButton watching={watching} count={issue.watchers.length} onToggle={toggleWatch} />
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={t("copyIssueLink")}
          onClick={() => copy(window.location.href, t("linkCopied"))}
        >
          <Link2 className="size-4" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon-sm"
          aria-label={t("copyIssueKey")}
          onClick={() => copy(key, t("issueKeyCopied"))}
        >
          <Copy className="size-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={t("moreIssueActions")}>
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {/* Type and sprint are edited in the Details column; no duplicate bar here. */}
            <DropdownMenuItem variant="destructive" onSelect={() => setArchiveOpen(true)}>
              {t("archiveIssue")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <AlertDialog open={archiveOpen} onOpenChange={setArchiveOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("archiveIssueTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("archiveIssueBody", { key })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void archiveIssue()}>{t("archiveIssue")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
            if (!event.dataTransfer?.types.includes("Files") || inEditor(event.target)) return;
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
          <ChildIssues
            issues={children}
            onAdd={() => setChildOpen(true)}
            onOpen={(child) => router.push(`/w/${ws}/issues/${formatIssueKey(child.projectKey, child.number)}`)}
          />
          <LinkedIssues
            groups={groups}
            onAdd={() => setLinkOpen(true)}
            onOpen={(linked) => router.push(`/w/${ws}/issues/${formatIssueKey(linked.projectKey, linked.number)}`)}
            onRemove={(target, relation) =>
              void removeIssueLinkAction({ workspaceId, key, targetId: target.id, relation }).then((result) => {
                if (!result.ok) return toast.error(result.error.message);
                toast.success(t("linkRemoved"));
                refresh();
              })
            }
          />
          <CreateIssueDialog
            open={childOpen}
            onOpenChange={setChildOpen}
            workspaceId={workspaceId}
            projectKey={issue.projectKey}
            defaultParentId={issue.id}
            defaultType={issue.type === "epic" ? "task" : "subtask"}
          />
          <LinkIssueDialog
            open={linkOpen}
            onOpenChange={setLinkOpen}
            searchIssues={(term) =>
              searchLinkableIssuesAction({ workspaceId, query: term }).then((result) => (result.ok ? result.data : []))
            }
            onLink={(target, relation: IssueRelation) =>
              createIssueLinkAction({
                workspaceId,
                key,
                targetKey: formatIssueKey(target.projectKey, target.number),
                relation,
              }).then((result) => {
                if (!result.ok) {
                  toast.error(result.error.message);
                  return false;
                }
                toast.success(t("issuesLinked"));
                refresh();
                return true;
              })
            }
          />
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">{t("attachments")}</h2>
            <AttachmentDropzone onFiles={(files) => uploads.add(files)} />
            <UploadList items={uploads.items} onCancel={uploads.cancel} onRetry={uploads.retry} onRemove={uploads.remove} />
            {attachmentList.length === 0 && uploads.items.length === 0 ? (
              <EmptyState title={t("noAttachmentsYet")} />
            ) : (
              <div className="flex flex-col gap-2">
                {lightboxItems.length > 0 ? (
                  <AttachmentGrid
                    attachments={attachmentList.filter((attachment) => attachment.kind === "image")}
                    onOpen={openPreview}
                    onDelete={(item) => setDeleteTarget(item)}
                    canDelete={canDeleteAttachment}
                  />
                ) : null}
                <div
                  className={cn(
                    "overflow-hidden rounded-lg border border-border bg-card",
                    attachmentList.every((attachment) => attachment.kind === "image") && "hidden",
                  )}
                >
                  {attachmentList
                    .filter((attachment) => attachment.kind !== "image")
                    .map((attachment) => (
                      <AttachmentRow
                        key={attachment.id}
                        attachment={attachment}
                        onOpen={openPreview}
                        onDownload={(item) => item.previewUrl && window.open(item.previewUrl, "_blank", "noopener")}
                        canDelete={canDeleteAttachment(attachment)}
                        onDelete={(item) => setDeleteTarget(item)}
                      />
                    ))}
                </div>
              </div>
            )}
            {lightboxItems.length > 0 ? (
              <Lightbox
                items={lightboxItems}
                index={lightboxIndex ?? 0}
                onIndexChange={setLightboxIndex}
                open={lightboxIndex !== null}
                onOpenChange={(open) => !open && setLightboxIndex(null)}
              />
            ) : null}
            <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{t("deleteAttachmentTitle")}</AlertDialogTitle>
                  <AlertDialogDescription>
                    {deleteTarget?.kind === "image"
                      ? t("deleteAttachmentImageBody", { name: deleteTarget.name })
                      : t("deleteAttachmentBody", { name: deleteTarget?.name ?? "" })}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={deleting}
                    onClick={() => void removeAttachment()}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    {t("delete")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </section>
          {mentionedIn.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h2 className="text-base font-semibold">{t("mentionedIn")}</h2>
              <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
                {mentionedIn.map((page) => (
                  <li key={page.pageId}>
                    <Link
                      href={`/w/${ws}/wiki/${page.spaceKey}/${page.pageId}`}
                      className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent"
                    >
                      <BookOpen className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 truncate">{page.title}</span>
                      <span className="text-xs text-muted-foreground">{page.spaceKey}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <Tabs defaultValue="comments">
            <TabsList>
              <TabsTrigger value="comments">{t("comments")}</TabsTrigger>
              <TabsTrigger value="activity">{t("activity")}</TabsTrigger>
            </TabsList>
            <TabsContent value="comments" className="pt-3">
              <CommentThread
                comments={comments}
                workspaceId={workspaceId}
                issueKey={key}
                issueId={issue.id}
                members={members}
                viewerId={viewerId}
                canModerate={canModerate}
              />
            </TabsContent>
            <TabsContent value="activity" className="pt-3">
              <ActivityLog events={events} />
            </TabsContent>
          </Tabs>
        </div>
        <IssueFieldsClient workspaceId={workspaceId} issue={issue} people={people} sprints={sprints} labels={labels} parents={parents} />
      </div>
    </div>
  );
}
