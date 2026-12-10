"use client";

import { Image } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { generateHTML, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Check, Download, FileText, Image as ImageIcon, MessageSquareText, Paperclip, Plus, Send, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addPageCommentAction, deletePageCommentAction, resolvePageCommentAction, restorePageAction } from "@/app/actions/wiki";
import { PageHeader } from "@/components/shell/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { UserAvatar } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { StatusLozenge } from "@/components/ui/lozenge";
import { IssueChip } from "@/components/wiki/editor-nodes";
import { Outline, type OutlineItem } from "@/components/wiki/outline";
import { ReadingColumn } from "@/components/wiki/reading-column";
import { uploadFile } from "@/lib/attachments/upload-client";
import { formatDate } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";
import type { PageCommentView, RelatedIssue } from "@/lib/wiki/service";
import type { TreePage } from "../space-tree-client";
import { SpaceTreeClient } from "../space-tree-client";
import { PageActionsClient } from "./page-actions-client";

type Attachment = {
  id: string;
  name: string;
  sizeBytes: number;
  kind: "image" | "file";
  downloadUrl: string;
  uploader: string;
  uploaderId: string;
};
type Crumb = { label: string; href?: string };

type PageViewClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  pageId: string;
  breadcrumb: Crumb[];
  title: string;
  contentJson: Record<string, unknown> | null;
  version: number;
  editor: string;
  updated: string;
  archived: boolean;
  canEdit: boolean;
  canManage: boolean;
  hasDraft: boolean;
  pages: TreePage[];
  relatedIssues: RelatedIssue[];
  attachments: Attachment[];
  parents: { id: string; title: string }[];
  comments: PageCommentView[];
  currentUserId: string;
};

/** Same extension set as the editor, so the rendered view matches what was written. */
const RENDER_EXTENSIONS = [StarterKit, TaskList, TaskItem.configure({ nested: true }), TableKit, Image];

const CONTENT_STYLES = [
  "[&_p]:mb-2 [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold",
  "[&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:text-base [&_h3]:font-semibold",
  "[&_ul]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:mb-2 [&_ol]:list-decimal [&_ol]:pl-5",
  "[&_ul[data-type='taskList']]:list-none [&_ul[data-type='taskList']]:pl-0",
  "[&_blockquote]:mb-2 [&_blockquote]:border-l-2 [&_blockquote]:border-border-strong [&_blockquote]:pl-3",
  "[&_code]:rounded-md [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono",
  "[&_pre]:mb-2 [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:font-mono",
  "[&_table]:mb-3 [&_table]:w-full [&_table]:border-collapse",
  "[&_th]:border [&_th]:border-border [&_th]:px-2 [&_td]:border [&_td]:border-border [&_td]:px-2",
].join(" ");

const CONTENT_CLASS = cn("text-sm leading-6", CONTENT_STYLES);

/** A text selection in the rendered content: plain-text offsets plus the quoted text. */
type ContentSelection = { from: number; to: number; quote: string; top: number; left: number };

/** Plain-text offsets of a DOM selection range, measured over the rendered content's text nodes. */
function selectionOffsets(root: HTMLElement, range: Range): { from: number; to: number } | null {
  let from: number | null = null;
  let to: number | null = null;
  let total = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    const length = text.nodeValue?.length ?? 0;
    if (range.intersectsNode(text)) {
      if (from === null) from = total + (text === range.startContainer ? range.startOffset : 0);
      to = total + (text === range.endContainer ? range.endOffset : length);
    }
    total += length;
  }
  if (from === null || to === null || from >= to) return null;
  return { from, to };
}

function formatSize(bytes: number): string {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

function AttachmentIcon({ kind }: { kind: Attachment["kind"] }) {
  const Icon = kind === "image" ? ImageIcon : FileText;
  return <Icon className="size-4 text-muted-foreground" />;
}

function CommentThread({
  comment,
  workspaceId,
  spaceKey,
  pageId,
  currentUserId,
  canManage,
  depth = 0,
}: {
  comment: PageCommentView;
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  currentUserId: string;
  canManage: boolean;
  depth?: number;
}) {
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const terr = useTranslations("errors");
  const locale = useLocale();
  const [replyDraft, setReplyDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const own = comment.authorId === currentUserId;
  const modifiable = own || canManage;

  const run = async (action: () => Promise<{ ok: boolean; error?: { message: string } }>, message: string) => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    toast.success(message);
    router.refresh();
  };

  return (
    <div className={cn("flex gap-2", depth > 0 && "ml-8")}>
      <UserAvatar id={comment.authorId} name={comment.author} className="size-6" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-xs font-medium">
          {comment.author}
          <span className="font-normal text-muted-foreground">
            {formatDate(comment.createdAt, locale)}
            {comment.editedAt ? t("editedSuffix") : ""}
          </span>
          {comment.resolved && comment.parentCommentId === null ? (
            <span className="text-xs text-muted-foreground">{t("resolvedSuffix")}</span>
          ) : null}
        </p>
        {comment.anchor ? (
          <p className="mt-1 border-l-2 border-primary pl-2 text-xs text-muted-foreground italic">“{comment.anchor.quote}”</p>
        ) : null}
        <p className="text-sm">{comment.bodyText}</p>
        <div className="mt-1 flex items-center gap-1 text-xs">
          {comment.parentCommentId === null && modifiable ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              className="px-1.5 text-xs"
              onClick={() =>
                run(
                  () => resolvePageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id, resolved: !comment.resolved }),
                  comment.resolved ? t("threadReopened") : t("threadResolved"),
                )
              }
            >
              <Check className="size-3" /> {comment.resolved ? tw("reopen") : tw("resolve")}
            </Button>
          ) : null}
          {modifiable ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              className="px-1.5 text-xs text-muted-foreground"
              onClick={() =>
                run(() => deletePageCommentAction({ workspaceId, spaceKey, pageId, commentId: comment.id }), t("commentDeleted"))
              }
            >
              <Trash2 className="size-3" /> {t("delete")}
            </Button>
          ) : null}
        </div>

        {depth === 0 ? (
          <form
            className="mt-2 flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const body = replyDraft.trim();
              if (!body) return;
              setReplyDraft("");
              void run(
                () => addPageCommentAction({ workspaceId, spaceKey, pageId, parentCommentId: comment.id, bodyText: body }),
                t("replyAdded"),
              );
            }}
          >
            <Input
              aria-label={tw("replyAria")}
              placeholder={tw("replyPlaceholder")}
              value={replyDraft}
              onChange={(event) => setReplyDraft(event.target.value)}
              className="h-7"
            />
            <Button type="submit" size="icon-sm" variant="secondary" aria-label={tw("sendReply")} disabled={busy || !replyDraft.trim()}>
              <Send className="size-4" />
            </Button>
          </form>
        ) : null}

        {comment.replies.map((reply) => (
          <CommentThread
            key={reply.id}
            comment={reply}
            workspaceId={workspaceId}
            spaceKey={spaceKey}
            pageId={pageId}
            currentUserId={currentUserId}
            canManage={canManage}
            depth={depth + 1}
          />
        ))}
      </div>
    </div>
  );
}

export function PageViewClient(props: PageViewClientProps) {
  const {
    workspaceSlug,
    workspaceId,
    spaceKey,
    spaceName,
    pageId,
    breadcrumb,
    title,
    contentJson,
    version,
    editor,
    updated,
    archived,
    canEdit,
    canManage,
    hasDraft,
    pages,
    relatedIssues,
    attachments,
    parents,
    comments,
    currentUserId,
  } = props;
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const ti = useTranslations("issues");
  const terr = useTranslations("errors");
  const [commentDraft, setCommentDraft] = React.useState("");
  const [anchor, setAnchor] = React.useState<ContentSelection | null>(null);
  const [anchorOpen, setAnchorOpen] = React.useState(false);
  const [anchorDraft, setAnchorDraft] = React.useState("");
  const [posting, setPosting] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  const [outline, setOutline] = React.useState<OutlineItem[]>([]);

  // generateHTML (ProseMirror's DOMSerializer) and sanitizeHtml (DOMParser) both need
  // the browser DOM, so SSR renders the empty state and the content fills in after hydration.
  const [html, setHtml] = React.useState("");
  React.useEffect(() => {
    if (contentJson) setHtml(sanitizeHtml(generateHTML(contentJson as JSONContent, RENDER_EXTENSIONS)));
  }, [contentJson]);

  React.useLayoutEffect(() => {
    const root = contentRef.current;
    if (!root || !html) return;
    const items: OutlineItem[] = [];
    root.querySelectorAll("h2, h3").forEach((heading, index) => {
      const id = `heading-${index}`;
      heading.id = id;
      items.push({ id, title: heading.textContent ?? "", level: heading.tagName === "H2" ? 1 : 2 });
    });
    setOutline(items);
  }, [html]);

  /** Capture a text selection in the rendered content and show the inline-comment button. */
  const onContentSelectEnd = React.useCallback(() => {
    const root = contentRef.current;
    const selection = window.getSelection();
    if (!root || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
      setAnchor(null);
      return;
    }
    const range = selection.getRangeAt(0);
    if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
      setAnchor(null);
      return;
    }
    const quote = selection.toString().trim();
    const offsets = quote ? selectionOffsets(root, range) : null;
    if (!offsets) {
      setAnchor(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    setAnchor({ ...offsets, quote: quote.slice(0, 1000), top: Math.max(8, rect.top - 40), left: rect.left + rect.width / 2 });
  }, []);

  // Selection listeners are attached to the content node directly (not as JSX
  // handlers) so the rendered content stays a static element in the markup.
  const contentRefCallback = React.useCallback(
    (node: HTMLDivElement | null) => {
      contentRef.current = node;
      if (!node) return;
      node.addEventListener("mouseup", onContentSelectEnd);
      node.addEventListener("keyup", onContentSelectEnd);
      return () => {
        node.removeEventListener("mouseup", onContentSelectEnd);
        node.removeEventListener("keyup", onContentSelectEnd);
      };
    },
    [onContentSelectEnd],
  );

  // The floating button is positioned at the selection; any scroll invalidates it.
  React.useEffect(() => {
    if (!anchor) return;
    const clear = () => setAnchor(null);
    window.addEventListener("scroll", clear, true);
    return () => window.removeEventListener("scroll", clear, true);
  }, [anchor]);

  const addAnchoredComment = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = anchorDraft.trim();
    const selected = anchor;
    if (!body || !selected) return;
    setPosting(true);
    void (async () => {
      const result = await addPageCommentAction({
        workspaceId,
        spaceKey,
        pageId,
        bodyText: body,
        anchor: { from: selected.from, to: selected.to, quote: selected.quote },
      });
      setPosting(false);
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setAnchorOpen(false);
      setAnchor(null);
      setAnchorDraft("");
      window.getSelection()?.removeAllRanges();
      toast.success(ti("commentAdded"));
      router.refresh();
    })();
  };

  const addComment = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = commentDraft.trim();
    if (!body) return;
    setCommentDraft("");
    void (async () => {
      const result = await addPageCommentAction({ workspaceId, spaceKey, pageId, bodyText: body });
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      toast.success(ti("commentAdded"));
      router.refresh();
    })();
  };

  const addAttachment = async (file: File) => {
    setUploading(true);
    try {
      await uploadFile({ pageId }, file);
      toast.success(t("attached", { name: file.name }));
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : ti("uploadFailed"));
    } finally {
      setUploading(false);
    }
  };

  const restorePage = async () => {
    setBusy(true);
    const result = await restorePageAction({ workspaceId, spaceKey, pageId });
    setBusy(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    toast.success(t("pageRestored"));
    router.refresh();
  };

  return (
    <div className="flex gap-5 p-5">
      <aside className="hidden w-48 shrink-0 lg:block">
        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{tw("pageTreeAria")}</p>
        <SpaceTreeClient
          workspaceSlug={workspaceSlug}
          workspaceId={workspaceId}
          spaceKey={spaceKey}
          pages={pages}
          canEdit={canEdit}
          className="mt-2"
        />
      </aside>

      <div className="min-w-0 flex-1">
        <Breadcrumb className="mb-3">
          <BreadcrumbList>
            {breadcrumb.map((crumb, index) => (
              <React.Fragment key={`${crumb.href ?? "page"}-${crumb.label}`}>
                <BreadcrumbItem>
                  {crumb.href ? (
                    <BreadcrumbLink asChild>
                      <Link href={crumb.href}>{crumb.label}</Link>
                    </BreadcrumbLink>
                  ) : (
                    <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                  )}
                </BreadcrumbItem>
                {index < breadcrumb.length - 1 ? <BreadcrumbSeparator /> : null}
              </React.Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>

        <PageHeader
          title={title}
          meta={
            version > 0
              ? hasDraft
                ? t("metaWithDraft", { editor, updated, version })
                : t("meta", { editor, updated, version })
              : t("noContentPublished")
          }
          actions={
            <PageActionsClient
              workspaceSlug={workspaceSlug}
              workspaceId={workspaceId}
              spaceKey={spaceKey}
              pageId={pageId}
              archived={archived}
              canEdit={canEdit}
              spaceName={spaceName}
              parents={parents}
            />
          }
        />

        {archived ? (
          <Alert variant="warning" className="mt-4">
            <AlertTitle>{t("archivedTitle")}</AlertTitle>
            <AlertDescription>
              {t("archivedBody")}
              {canEdit ? (
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => void restorePage()}>
                  {t("restorePage")}
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        <ReadingColumn className="flex flex-col gap-6 px-0">
          <section className="flex flex-col gap-3">
            {html ? (
              // biome-ignore lint/security/noDangerouslySetInnerHtml: html is TipTap-generated and passed through sanitizeHtml() above
              <div ref={contentRefCallback} className={CONTENT_CLASS} dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <p className="text-sm text-muted-foreground">{t("noContent")}</p>
            )}
            {anchor ? (
              <Button
                type="button"
                size="sm"
                className="fixed z-50 -translate-x-1/2 shadow-md"
                style={{ top: anchor.top, left: anchor.left }}
                onClick={() => setAnchorOpen(true)}
              >
                <MessageSquareText className="size-4" /> {t("commentOnSelection")}
              </Button>
            ) : null}
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="text-base font-semibold">{t("relatedIssues")}</h2>
            {relatedIssues.length ? (
              <ul className="flex flex-col gap-2">
                {relatedIssues.map((issue) => (
                  <li key={issue.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                    <IssueChip issueKey={issue.key} />
                    <span className="min-w-0 flex-1 truncate text-sm">{issue.title}</span>
                    <StatusLozenge status={issue.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title={t("noRelatedIssues")} />
            )}
          </section>

          <section className="flex flex-col gap-2">
            <h2 className="flex items-center gap-1.5 text-base font-semibold">
              <Paperclip className="size-4" /> {ti("attachments")}
            </h2>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void addAttachment(file);
                event.target.value = "";
              }}
            />
            {attachments.length ? (
              <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
                {attachments.map((file) => (
                  <li key={file.id} className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
                    <AttachmentIcon kind={file.kind} />
                    <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
                    <span className="text-xs text-muted-foreground">{formatSize(file.sizeBytes)}</span>
                    <UserAvatar id={file.uploaderId} name={file.uploader} className="size-5" />
                    <a
                      href={file.downloadUrl}
                      aria-label={ti("downloadNamed", { name: file.name })}
                      className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent"
                    >
                      <Download className="size-4" />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={ti("noAttachmentsYet")}
                action={
                  canEdit ? (
                    <Button size="sm" disabled={uploading} onClick={() => fileInputRef.current?.click()}>
                      <Plus className="size-4" /> {uploading ? t("uploading") : t("addAttachment")}
                    </Button>
                  ) : undefined
                }
              />
            )}
          </section>

          <section id="comments" className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">{ti("comments")}</h2>
            {comments.map((comment) => (
              <CommentThread
                key={comment.id}
                comment={comment}
                workspaceId={workspaceId}
                spaceKey={spaceKey}
                pageId={pageId}
                currentUserId={currentUserId}
                canManage={canManage}
              />
            ))}
            {comments.length === 0 ? <EmptyState title={t("noComments")} /> : null}
            <form className="flex flex-col gap-2" onSubmit={addComment}>
              <Textarea
                aria-label={ti("writeCommentAria")}
                placeholder={t("writeCommentPlaceholder")}
                value={commentDraft}
                onChange={(event) => setCommentDraft(event.target.value)}
              />
              <div className="flex justify-end">
                <Button type="submit" disabled={!commentDraft.trim()}>
                  {ti("comment")}
                </Button>
              </div>
            </form>
          </section>
        </ReadingColumn>
      </div>

      <aside className="hidden w-44 shrink-0 xl:block">
        {outline.length ? (
          <Outline
            items={outline}
            onSelect={(id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="sticky top-4"
          />
        ) : (
          <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("outline")}</p>
        )}
      </aside>

      <Dialog
        open={anchorOpen}
        onOpenChange={(open) => {
          setAnchorOpen(open);
          if (!open) setAnchor(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("commentOnSelection")}</DialogTitle>
            <DialogDescription>
              <span className="border-l-2 border-primary pl-2 text-xs text-muted-foreground italic">“{anchor?.quote}”</span>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={addAnchoredComment}>
            <Textarea
              aria-label={t("commentOnSelectedText")}
              placeholder={t("anchorPlaceholder")}
              value={anchorDraft}
              onChange={(event) => setAnchorDraft(event.target.value)}
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setAnchorOpen(false)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={!anchorDraft.trim() || posting}>
                {posting ? t("posting") : ti("comment")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
