"use client";

import { CircleDot, Maximize2, MessageSquareText, Minimize2, Paperclip, Tag } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addPageCommentAction } from "@/app/actions/wiki-comments";
import { linkIssueToPageAction, restorePageAction } from "@/app/actions/wiki-pages";
import { AddMenu } from "@/components/disclosure/add-menu";
import { useRevealed } from "@/components/disclosure/use-revealed";
import { Lightbox, type LightboxItem, toLightboxItem } from "@/components/issues/lightbox";
import { PageHeader } from "@/components/shell/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { IssuePicker } from "@/components/wiki/editor/issue-picker";
import { InlineCommentAnchors } from "@/components/wiki/inline-comment-anchors";
import { Outline } from "@/components/wiki/outline";
import { type PageAttachment, PageAttachments } from "@/components/wiki/page-attachments";
import { PageBacklinks } from "@/components/wiki/page-backlinks";
import { PageBreadcrumb, type PageCrumb } from "@/components/wiki/page-breadcrumb";
import { WikiPageCommentsSection } from "@/components/wiki/page-comments";
import { WikiPageFrame } from "@/components/wiki/page-frame";
import { PageLabels } from "@/components/wiki/page-labels";
import { PageReactions } from "@/components/wiki/page-reactions";
import { PageRelatedIssues } from "@/components/wiki/page-related-issues";
import { useWikiPageContent } from "@/components/wiki/use-wiki-page-content";
import { VerificationBadge } from "@/components/wiki/verification-badge";
import { uploadFile } from "@/lib/attachments/upload-client";
import type { PageCommentView, PagePermissionView, PageReactionView, RelatedIssue } from "@/lib/wiki/types";
import type { VerificationState } from "@/lib/wiki/verification-state";

// Page management dialogs (move/archive/permissions) are only needed by
// editors; keep their chunk off the reading path.
const PageActionsClient = dynamic(() => import("@/components/wiki/page-actions-client").then((module) => module.PageActionsClient), {
  ssr: false,
});

type PageViewClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  pageId: string;
  breadcrumb: PageCrumb[];
  title: string;
  /** Server-rendered + sanitized HTML for the published content. */
  initialHtml?: string;
  version: number;
  editor: string;
  updated: string;
  archived: boolean;
  canEdit: boolean;
  canManage: boolean;
  /** Ownership + verification (C1). */
  ownerId: string | null;
  ownerName: string | null;
  verificationState: VerificationState;
  verifiedDateLabel: string | null;
  canClearVerification: boolean;
  /** Page watch subscription state (C3/F9). */
  watching: boolean;
  watchCount: number;
  /** The caller starred this page (Phase 3). */
  starred: boolean;
  inheritSpaceAccess: boolean;
  pagePermissions: PagePermissionView[];
  viewCount: number;
  reactions: PageReactionView[];
  members: { id: string; name: string; email: string }[];
  hasDraft: boolean;
  relatedIssues: RelatedIssue[];
  /** Pages linking to this one (already ACL-filtered server-side). */
  backlinks: { id: string; title: string; spaceKey: string }[];
  /** Labels on this page, alphabetical. */
  labels: string[];
  attachments: PageAttachment[];
  comments: PageCommentView[];
  /** Cursor for the earlier root comments, when the first page was not the last. */
  commentsNextCursor?: string | null;
  currentUserId: string;
};

export function PageViewClient(props: PageViewClientProps) {
  const {
    workspaceSlug,
    workspaceId,
    spaceKey,
    spaceName,
    pageId,
    breadcrumb,
    title,
    initialHtml,
    version,
    editor,
    updated,
    archived,
    canEdit,
    canManage,
    ownerId,
    ownerName,
    verificationState,
    verifiedDateLabel,
    canClearVerification,
    watching,
    watchCount,
    starred,
    inheritSpaceAccess,
    pagePermissions,
    viewCount,
    reactions,
    members,
    hasDraft,
    relatedIssues,
    backlinks,
    labels,
    attachments,
    comments,
    commentsNextCursor,
    currentUserId,
  } = props;
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const ti = useTranslations("issues");
  const terr = useTranslations("errors");
  const [posting, setPosting] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [fullWidth, setFullWidth] = React.useState(false);
  const revealed = useRevealed<"labels">();
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [issuePickerOpen, setIssuePickerOpen] = React.useState(false);
  const [linkingIssue, setLinkingIssue] = React.useState(false);
  const linkIssue = async (chip: { projectKey: string; number: number }) => {
    if (linkingIssue) return;
    setLinkingIssue(true);
    try {
      const result = await linkIssueToPageAction({
        workspaceId,
        spaceKey,
        pageId,
        issueKey: `${chip.projectKey}-${chip.number}`,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("issueLinked", { key: `${chip.projectKey}-${chip.number}` }));
      router.refresh();
    } finally {
      setLinkingIssue(false);
    }
  };
  const issueLookup = React.useMemo(
    () => new Map(relatedIssues.map((issue) => [issue.key, { title: issue.title, status: issue.status }])),
    [relatedIssues],
  );
  const { html, contentRef, outline, contentRefCallback, anchor, setAnchor, anchorOpen, setAnchorOpen, anchorDraft, setAnchorDraft } =
    useWikiPageContent(issueLookup, initialHtml);
  const [activeHeading, setActiveHeading] = React.useState<string | undefined>(undefined);
  const [lightbox, setLightbox] = React.useState<{ items: LightboxItem[]; index: number } | null>(null);
  const onContentClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    // A linked image keeps behaving as a link.
    if (!(target instanceof HTMLImageElement) || target.closest("a")) return;
    const found = new Map<string, LightboxItem>();
    let clickedId: string | undefined;
    for (const img of event.currentTarget.querySelectorAll("img")) {
      const src = img.getAttribute("src") ?? "";
      const id = /^\/api\/attachments\/([0-9a-fA-F-]{36})\/download$/.exec(src)?.[1];
      if (!id) continue;
      if (img === target) clickedId = id;
      const file = attachments.find((attachment) => attachment.id === id);
      found.set(id, toLightboxItem({ id, name: file?.name || img.alt || ti("preview"), kind: "image", downloadUrl: src }));
    }
    const items = [...found.values()];
    const index = items.findIndex((item) => item.id === clickedId);
    if (index >= 0) setLightbox({ items, index });
  };

  // Highlight the heading currently being read in the TOC (C4).
  React.useEffect(() => {
    if (outline.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveHeading(entry.target.id);
        }
      },
      { rootMargin: "-80px 0px -70% 0px", threshold: 0 },
    );
    for (const item of outline) {
      const element = document.getElementById(item.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [outline]);

  const selectHeading = (id: string) => {
    setActiveHeading(id);
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    document.getElementById(id)?.scrollIntoView({ behavior, block: "start" });
    window.history.pushState(null, "", `#${id}`);
  };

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

  const hasDetails =
    labels.length > 0 ||
    revealed.isRevealed("labels") ||
    relatedIssues.length > 0 ||
    backlinks.length > 0 ||
    attachments.length > 0 ||
    uploading;
  const addItems = [
    {
      id: "label",
      label: t("addMenu.label"),
      icon: Tag,
      onSelect: () => revealed.reveal("labels"),
      hidden: labels.length > 0 || revealed.isRevealed("labels"),
    },
    { id: "related", label: t("addMenu.relatedIssue"), icon: CircleDot, onSelect: () => setIssuePickerOpen(true) },
    { id: "attachment", label: t("addMenu.attachment"), icon: Paperclip, onSelect: () => fileInputRef.current?.click() },
  ];

  // No headings, no rail content: an "Outline" caption over nothing only looks broken.
  const outlineRail = outline.length ? (
    <Outline variant="sidebar" items={outline} activeId={activeHeading} onSelect={selectHeading} />
  ) : null;

  return (
    <WikiPageFrame rail={outlineRail} fullWidth={fullWidth}>
      <div className="min-w-0">
        <PageBreadcrumb items={breadcrumb} />

        <PageHeader
          title={title}
          meta={
            <>
              {version > 0
                ? hasDraft
                  ? t("metaWithDraft", { editor, updated, version })
                  : t("meta", { editor, updated, version })
                : t("noContentPublished")}
              {` · ${t("views", { count: viewCount })}`}
            </>
          }
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label={t("fullWidth")}
                aria-pressed={fullWidth}
                onClick={() => setFullWidth((value) => !value)}
              >
                {fullWidth ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </Button>
              <PageActionsClient
                workspaceSlug={workspaceSlug}
                workspaceId={workspaceId}
                spaceKey={spaceKey}
                pageId={pageId}
                archived={archived}
                canEdit={canEdit}
                canManage={canManage}
                title={title}
                ownerId={ownerId}
                isVerified={verificationState === "verified" || verificationState === "review-due"}
                canClearVerification={canClearVerification}
                watching={watching}
                watchCount={watchCount}
                starred={starred}
                inheritSpaceAccess={inheritSpaceAccess}
                pagePermissions={pagePermissions}
                members={members}
                spaceName={spaceName}
              />
            </>
          }
        />
        {/* Show by exception: a page nobody has verified and that is not stale has no verification line. */}
        {verificationState !== "unverified" ? (
          <div className="mt-2">
            <VerificationBadge state={verificationState} owner={ownerName ?? undefined} dateLabel={verifiedDateLabel ?? undefined} />
          </div>
        ) : null}

        {archived ? (
          <Alert variant="warning" className="mt-4">
            <AlertTitle>{t("archivedTitle")}</AlertTitle>
            <AlertDescription>
              {t("archivedBody")}
              {canEdit ? (
                <div className="mt-2">
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => void restorePage()}>
                    {t("restorePage")}
                  </Button>
                </div>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        <div className="mt-6 flex flex-col gap-6">
          {outline.length >= 3 ? (
            <div className="xl:hidden">
              <Outline variant="sidebar" items={outline} activeId={activeHeading} onSelect={selectHeading} />
            </div>
          ) : null}
          <section className="flex flex-col gap-3">
            {html ? (
              <>
                {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated click on images inside server HTML */}
                <div className="[&_img]:cursor-zoom-in" onClick={onContentClick}>
                  {/* biome-ignore lint/security/noDangerouslySetInnerHtml: html is TipTap-generated and passed through sanitizeHtml() above */}
                  <div ref={contentRefCallback} className="wiki-prose" dangerouslySetInnerHTML={{ __html: html }} />
                </div>
                <InlineCommentAnchors containerRef={contentRef} comments={comments} html={html} />
              </>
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

          {/* Details: only rows that have something to show. Empty rows come back through the Add menu. */}
          {hasDetails ? (
            <div className="flex flex-col divide-y divide-border border-y border-border">
              <PageLabels
                workspaceId={workspaceId}
                spaceKey={spaceKey}
                pageId={pageId}
                base={`/w/${workspaceSlug}/wiki/${spaceKey}`}
                labels={labels}
                canEdit={canEdit && !archived}
                revealed={revealed.isRevealed("labels")}
              />
              <PageRelatedIssues
                issues={relatedIssues}
                canAdd={canEdit && !archived}
                adding={linkingIssue}
                onAdd={() => setIssuePickerOpen(true)}
              />
              <PageBacklinks workspaceSlug={workspaceSlug} backlinks={backlinks} />
              <PageAttachments
                attachments={attachments}
                canEdit={canEdit}
                uploading={uploading}
                onRequestAdd={() => fileInputRef.current?.click()}
              />
            </div>
          ) : null}
          {canEdit && !archived ? (
            <div className="-mt-3">
              <AddMenu items={addItems} className="-ml-2 pointer-coarse:h-11" />
              <input
                ref={fileInputRef}
                type="file"
                tabIndex={-1}
                aria-hidden="true"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void addAttachment(file);
                  event.target.value = "";
                }}
              />
            </div>
          ) : null}
          {lightbox ? (
            <Lightbox
              items={lightbox.items}
              index={lightbox.index}
              onIndexChange={(index) => setLightbox({ ...lightbox, index })}
              open
              onOpenChange={(open) => !open && setLightbox(null)}
            />
          ) : null}

          <PageReactions workspaceId={workspaceId} spaceKey={spaceKey} pageId={pageId} reactions={reactions} />

          <WikiPageCommentsSection
            comments={comments}
            nextCursor={commentsNextCursor}
            workspaceId={workspaceId}
            spaceKey={spaceKey}
            pageId={pageId}
            currentUserId={currentUserId}
            canManage={canManage}
            members={members}
          />
        </div>
      </div>

      <Dialog
        open={anchorOpen}
        onOpenChange={(open) => {
          if (!open && posting) return;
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
              disabled={posting}
              onChange={(event) => setAnchorDraft(event.target.value)}
              autoFocus
            />
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={posting} onClick={() => setAnchorOpen(false)}>
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={!anchorDraft.trim() || posting}>
                {posting ? t("posting") : ti("comment")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <IssuePicker
        open={issuePickerOpen}
        onOpenChange={setIssuePickerOpen}
        workspaceId={workspaceId}
        onPick={(chip) => {
          setIssuePickerOpen(false);
          void linkIssue(chip);
        }}
      />
    </WikiPageFrame>
  );
}
