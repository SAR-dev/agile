"use client";

import type { Editor } from "@tiptap/react";
import { BookOpen, Copy, Link2, MoreHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { deleteAttachmentAction } from "@/app/actions/attachments";
import {
  archiveIssueAction,
  createIssueLinkAction,
  removeIssueLinkAction,
  searchLinkableIssuesAction,
  toggleWatcherAction,
  updateIssueAction,
} from "@/app/actions/issues";
import { AiStrip } from "@/components/ai/ai-strip";
import { type ActivityEvent, ActivityLog } from "@/components/issues/activity-log";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/issues/attachments";
import { BlockedBadge } from "@/components/issues/blocked-badge";
import { type ChildIssue, ChildIssues } from "@/components/issues/child-issues";
import { type CommentData, CommentThread } from "@/components/issues/comment-item";
import { InlineTitle } from "@/components/issues/inline-title";
import { Lightbox, type LightboxItem } from "@/components/issues/lightbox";
import { LinkIssueDialog } from "@/components/issues/link-issue-dialog";
import { type IssueRelation, LinkedIssues, type LinkGroup } from "@/components/issues/linked-issues";
import type { MentionMember } from "@/components/issues/mention-popover";
import {
  type IssuePerson,
  type LabelOption,
  type ParentOption,
  type SprintOption,
  SprintPicker,
  TypePicker,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey, type IssueType, TypeDot } from "@/components/ui/issue-meta";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ActionResult } from "@/lib/action-result";
import type { AttachmentView } from "@/lib/attachments/service";
import { uploadIssueFile } from "@/lib/attachments/upload-client";
import { formatDateTime } from "@/lib/format/date";
import type { IssueDetail, IssueEvent } from "@/lib/issues/service";
import { onEditRequest } from "@/lib/shortcuts";
import { formatIssueKey } from "@/lib/utils";
import { IssueFieldsClient } from "./issue-fields-client";

const DescriptionEditor = dynamic(() => import("@/components/wiki/editor-shell").then((module) => module.EditorShell), {
  ssr: false,
  loading: () => <Skeleton className="h-40 w-full rounded-lg border border-border" />,
});

type Props = {
  ws: string;
  workspaceId: string;
  issue: IssueDetail;
  descriptionHtml: string;
  attachments: AttachmentView[];
  people: IssuePerson[];
  sprints: SprintOption[];
  labels: LabelOption[];
  parents: ParentOption[];
  mentionedIn: { pageId: string; spaceKey: string; title: string }[];
  discussion: { comments: CommentData[]; members: MentionMember[]; viewerId: string; canModerate: boolean };
};

const EVENT_TEXT: Record<string, string> = {
  created: "created this issue",
  status_changed: "changed the status",
  assigned: "changed the assignee",
};
function activityFrom(events: IssueEvent[]): ActivityEvent[] {
  return events.map((event) => {
    const issueKey = typeof event.payload.issueKey === "string" ? event.payload.issueKey : null;
    const action =
      event.type === "link_added"
        ? `linked ${issueKey ?? "an issue"}`
        : event.type === "link_removed"
          ? `unlinked ${issueKey ?? "an issue"}`
          : (EVENT_TEXT[event.type] ?? event.type.replaceAll("_", " "));
    return { id: event.id, actor: event.actor, action, at: formatDateTime(event.createdAt) };
  });
}

/** Full issue view: header, description, related sections, discussion tabs and field column. */
export function IssuePageContent({
  ws,
  workspaceId,
  issue,
  descriptionHtml,
  attachments,
  people,
  sprints,
  labels,
  parents,
  mentionedIn,
  discussion,
}: Props) {
  const { comments, members, viewerId, canModerate } = discussion;
  const router = useRouter();
  const editorRef = useRef<Editor | null>(null);
  const [watching, setWatching] = useState(issue.watching);
  const [dirty, setDirty] = useState(false);
  const [menuTask, setMenuTask] = useState<"type" | "sprint" | null>(null);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Attachment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const key = formatIssueKey(issue.projectKey, issue.number);
  const events = activityFrom(issue.events);
  const createdAt = issue.events.find((event) => event.type === "created")?.createdAt;

  // Global `E` shortcut: focus the description editor.
  useEffect(() => onEditRequest(() => editorRef.current?.commands.focus("end")), []);

  const done = (result: ActionResult<unknown>, message: string) => {
    if (!result.ok) return toast.error(result.error.message);
    toast.success(message);
    router.refresh();
  };
  const copy = (value: string, message: string) => {
    void navigator.clipboard?.writeText(value);
    toast.success(message);
  };
  const saveTitle = (title: string) => {
    void updateIssueAction({ workspaceId, key, title }).then((result) => done(result, "Title updated"));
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
      toast.success(next ? "Watching issue" : "Stopped watching");
      router.refresh();
    });
  };
  const saveDescription = async () => {
    const editor = editorRef.current;
    if (!editor) return;
    const descriptionJson = editor.getJSON() as unknown as Record<string, unknown>;
    const result = await updateIssueAction({ workspaceId, key, description: editor.getText(), descriptionJson });
    if (result.ok) setDirty(false);
    done(result, "Description saved");
  };
  const changeType = (type: IssueType) => {
    setMenuTask(null);
    void updateIssueAction({ workspaceId, key, type }).then((result) => done(result, "Type converted"));
  };
  const changeSprint = (sprintId: string) => {
    setMenuTask(null);
    void updateIssueAction({ workspaceId, key, sprintId: sprintId || null }).then((result) => done(result, "Sprint updated"));
  };

  const attachmentList: Attachment[] = attachments.map((view) => ({
    id: view.id,
    name: view.name,
    size: view.sizeBytes,
    kind: view.kind,
    uploadedBy: view.uploadedBy,
    uploadedAt: formatDateTime(view.createdAt),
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

  const uploadFiles = async (files: File[]) => {
    setUploading(true);
    let succeeded = 0;
    let firstError = "";
    for (const file of files) {
      try {
        await uploadIssueFile(issue.id, file);
        succeeded += 1;
      } catch (error) {
        if (!firstError) firstError = error instanceof Error ? error.message : "Upload failed";
      }
    }
    setUploading(false);
    if (succeeded > 0) router.refresh();
    if (succeeded > 0 && firstError) toast.error(`Uploaded ${succeeded} of ${files.length} files; ${firstError}`);
    else if (firstError) toast.error(firstError);
    else if (succeeded > 0) toast.success(`Uploaded ${succeeded} ${succeeded === 1 ? "file" : "files"}`);
  };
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
    toast.success("Attachment deleted");
    router.refresh();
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
          aria-label="Copy issue link"
          onClick={() => copy(window.location.href, "Link copied")}
        >
          <Link2 className="size-4" />
        </Button>
        <Button type="button" variant="secondary" size="icon-sm" aria-label="Copy issue key" onClick={() => copy(key, "Issue key copied")}>
          <Copy className="size-4" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="More issue actions">
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setMenuTask("type")}>Convert type</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMenuTask("sprint")}>Move to sprint</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              onSelect={() =>
                void archiveIssueAction({ workspaceId, key }).then((result) => {
                  if (!result.ok) {
                    toast.error(result.error.message);
                    return;
                  }
                  toast.success("Issue archived");
                  router.push(`/w/${ws}/p/${issue.projectKey}/issues`);
                })
              }
            >
              Archive issue
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {menuTask ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2">
          <span className="text-xs font-medium text-muted-foreground">{menuTask === "type" ? "Convert to" : "Move to"}</span>
          {menuTask === "type" ? (
            <TypePicker value={toIssueType(issue.type)} onValueChange={(value) => changeType(value)} />
          ) : (
            <SprintPicker sprints={sprints} value="" onValueChange={changeSprint} />
          )}
          <Button type="button" size="sm" variant="ghost" onClick={() => setMenuTask(null)}>
            Cancel
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="flex min-w-0 flex-col gap-5">
          <AiStrip />
          <section className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Description</h2>
              <Button type="button" size="sm" variant="secondary" disabled={!dirty} onClick={() => void saveDescription()}>
                Save
              </Button>
            </div>
            <Suspense fallback={<Skeleton className="h-40 w-full rounded-lg border border-border" />}>
              <DescriptionEditor
                content={descriptionHtml}
                placeholder="Add a description…"
                onReady={(editor) => {
                  editorRef.current = editor;
                }}
                onChange={() => setDirty(true)}
                onUploadImage={(file) =>
                  uploadIssueFile(issue.id, file)
                    .then((view) => view.downloadUrl)
                    .catch((error) => {
                      toast.error(error instanceof Error ? error.message : "Image upload failed");
                      return null;
                    })
                }
              />
            </Suspense>
          </section>
          <ChildIssues
            issues={children}
            onAdd={() => toast.info("Add child uses the create dialog")}
            onOpen={(child) => router.push(`/w/${ws}/issues/${formatIssueKey(child.projectKey, child.number)}`)}
          />
          <LinkedIssues
            groups={groups}
            onAdd={() => setLinkOpen(true)}
            onOpen={(linked) => router.push(`/w/${ws}/issues/${formatIssueKey(linked.projectKey, linked.number)}`)}
            onRemove={(target, relation) =>
              void removeIssueLinkAction({ workspaceId, key, targetId: target.id, relation }).then((result) => {
                if (!result.ok) return toast.error(result.error.message);
                toast.success("Link removed");
                router.refresh();
              })
            }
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
                toast.success("Issues linked");
                router.refresh();
                return true;
              })
            }
          />
          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">Attachments</h2>
            {uploading ? (
              <p className="flex items-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground">
                <Skeleton className="size-3 rounded-full" /> Uploading files…
              </p>
            ) : (
              <AttachmentDropzone onFiles={(files) => void uploadFiles(files)} />
            )}
            {attachmentList.length === 0 ? (
              <EmptyState title="No attachments yet." />
            ) : (
              <div className="flex flex-col gap-2">
                {lightboxItems.length > 0 ? (
                  <AttachmentGrid attachments={attachmentList.filter((attachment) => attachment.kind === "image")} onOpen={openPreview} />
                ) : null}
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  {attachmentList.map((attachment) => (
                    <AttachmentRow
                      key={attachment.id}
                      attachment={attachment}
                      onOpen={openPreview}
                      onDownload={(item) => item.previewUrl && window.open(item.previewUrl, "_blank", "noopener")}
                      canDelete={attachment.uploadedBy.id === viewerId || canModerate}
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
                  <AlertDialogTitle>Delete this attachment?</AlertDialogTitle>
                  <AlertDialogDescription>“{deleteTarget?.name ?? ""}” will be removed from the issue.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    disabled={deleting}
                    onClick={() => void removeAttachment()}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </section>
          {mentionedIn.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h2 className="text-base font-semibold">Mentioned in</h2>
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
              <TabsTrigger value="comments">Comments</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
              <TabsTrigger value="history">History</TabsTrigger>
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
            <TabsContent value="history" className="pt-3">
              <ul className="divide-y divide-border rounded-lg border border-border">
                <li className="flex h-8 items-center gap-2 px-2 text-sm">
                  <span className="font-medium">Created</span>
                  <span className="text-xs text-muted-foreground">{createdAt ? formatDateTime(createdAt) : "—"}</span>
                </li>
                <li className="flex h-8 items-center gap-2 px-2 text-sm">
                  <span className="font-medium">Last updated</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(issue.updatedAt)}</span>
                </li>
                <li className="flex h-8 items-center gap-2 px-2 text-sm">
                  <span className="font-medium">Reporter</span>
                  <span className="text-xs text-muted-foreground">{issue.reporter.name}</span>
                </li>
              </ul>
            </TabsContent>
          </Tabs>
        </div>
        <IssueFieldsClient workspaceId={workspaceId} issue={issue} people={people} sprints={sprints} labels={labels} parents={parents} />
      </div>
    </div>
  );
}
