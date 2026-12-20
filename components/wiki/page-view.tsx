"use client";

import { CircleDot, FileText, Link2, Maximize2, MessageSquareText, Minimize2, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addPageCommentAction } from "@/app/actions/wiki-comments";
import { linkIssueToPageAction, restorePageAction } from "@/app/actions/wiki-pages";
import { Lightbox, type LightboxItem, toLightboxItem } from "@/components/issues/lightbox";
import { PageHeader } from "@/components/shell/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";
import { StatusLozenge } from "@/components/ui/lozenge";
import { IssuePicker } from "@/components/wiki/editor/issue-picker";
import { IssueChip } from "@/components/wiki/editor-nodes";
import { Outline } from "@/components/wiki/outline";
import { type PageAttachment, PageAttachments } from "@/components/wiki/page-attachments";
import { PageBreadcrumb, type PageCrumb } from "@/components/wiki/page-breadcrumb";
import { WikiPageCommentsSection } from "@/components/wiki/page-comments";
import { WikiPageFrame } from "@/components/wiki/page-frame";
import { PageLabels } from "@/components/wiki/page-labels";
import { PageMetaRow } from "@/components/wiki/page-meta-row";
import { PageReactions } from "@/components/wiki/page-reactions";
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
    currentUserId,
  } = props;
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const ti = useTranslations("issues");
  const terr = useTranslations("errors");
  const [commentDraft, setCommentDraft] = React.useState("");
  const [posting, setPosting] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [fullWidth, setFullWidth] = React.useState(false);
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
  const { html, outline, contentRefCallback, anchor, setAnchor, anchorOpen, setAnchorOpen, anchorDraft, setAnchorDraft } =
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

  const addComment = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = commentDraft.trim();
    if (!body || posting) return;
    setCommentDraft("");
    setPosting(true);
    void (async () => {
      try {
        const result = await addPageCommentAction({ workspaceId, spaceKey, pageId, bodyText: body });
        if (!result.ok) {
          toast.error(result.error?.message ?? terr("internal"));
          setCommentDraft(body);
          return;
        }
        toast.success(ti("commentAdded"));
        router.refresh();
      } finally {
        setPosting(false);
      }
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
        <div className="mt-2">
          <VerificationBadge state={verificationState} owner={ownerName ?? undefined} dateLabel={verifiedDateLabel ?? undefined} />
        </div>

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
              // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: delegated click on images inside server HTML
              <div className="[&_img]:cursor-zoom-in" onClick={onContentClick}>
                {/* biome-ignore lint/security/noDangerouslySetInnerHtml: html is TipTap-generated and passed through sanitizeHtml() above */}
                <div ref={contentRefCallback} className="wiki-prose" dangerouslySetInnerHTML={{ __html: html }} />
              </div>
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

          <div className="flex flex-col divide-y divide-border border-y border-border">
            <PageLabels
              workspaceId={workspaceId}
              spaceKey={spaceKey}
              pageId={pageId}
              base={`/w/${workspaceSlug}/wiki/${spaceKey}`}
              labels={labels}
              canEdit={canEdit && !archived}
            />

            <PageMetaRow
              icon={CircleDot}
              title={t("relatedIssues")}
              count={relatedIssues.length || undefined}
              summary={relatedIssues.length ? undefined : t("noRelatedIssues")}
              action={
                canEdit && !archived ? (
                  <Button size="sm" variant="ghost" disabled={linkingIssue} onClick={() => setIssuePickerOpen(true)}>
                    <Plus className="size-4" /> {t("addRelatedIssue")}
                  </Button>
                ) : null
              }
            >
              {relatedIssues.length ? (
                <ul className="flex flex-col gap-1.5">
                  {relatedIssues.map((issue) => (
                    <li key={issue.key} className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2">
                      <IssueChip issueKey={issue.key} />
                      <span className="min-w-0 flex-1 basis-40 text-sm">{issue.title}</span>
                      <StatusLozenge category={issue.category} label={issue.statusName} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </PageMetaRow>

            {backlinks.length ? (
              <PageMetaRow id="page-linked-from" icon={Link2} title={t("linkedFrom")} count={backlinks.length}>
                <ul className="flex flex-col gap-1.5">
                  {backlinks.map((backlink) => (
                    <li key={backlink.id}>
                      <Link
                        href={`/w/${workspaceSlug}/wiki/${backlink.spaceKey}/${backlink.id}`}
                        className="flex min-h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm hover:bg-accent"
                      >
                        <FileText className="size-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate">{backlink.title}</span>
                        <span className="text-xs text-muted-foreground">{backlink.spaceKey}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </PageMetaRow>
            ) : null}

            <PageAttachments attachments={attachments} canEdit={canEdit} uploading={uploading} onAddFile={addAttachment} />
          </div>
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
            workspaceId={workspaceId}
            spaceKey={spaceKey}
            pageId={pageId}
            currentUserId={currentUserId}
            canManage={canManage}
            draft={commentDraft}
            onDraftChange={setCommentDraft}
            onSubmit={addComment}
            posting={posting}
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
