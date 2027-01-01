import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { formatCommentTime } from "@/components/comments/comment-time";
import { ProjectChatLayout } from "@/components/projects/project-chat-layout";
import { ProjectChatPanel } from "@/components/projects/project-chat-panel";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { PageViewClient } from "@/components/wiki/page-view";
import { pageChatConfig } from "@/lib/ai/page-chat";
import { listForPage } from "@/lib/attachments/list";
import type { AttachmentView } from "@/lib/attachments/types";
import { formatDate, formatDateTime } from "@/lib/format/date";
import { getUploadLimitsSafe } from "@/lib/images/policy";
import { getCtx } from "@/lib/permissions/ctx";
import { pageLinkIdsFromJson } from "@/lib/wiki/content";
import { listPageLabels, listSpaceLabels } from "@/lib/wiki/labels";
import { listChildPages } from "@/lib/wiki/macros";
import { listPageComments } from "@/lib/wiki/page-comments";
import { listPageBacklinks, resolvePageLinks } from "@/lib/wiki/page-links";
import { getPage } from "@/lib/wiki/read-model";
import { pageLinkRenderMap, renderWikiHtml } from "@/lib/wiki/render-html";
import { getSpace } from "@/lib/wiki/spaces";
import { pageStarred } from "@/lib/wiki/stars";
import type { PageCommentView } from "@/lib/wiki/types";
import { pageWatchState } from "@/lib/wiki/watch";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

export default async function WikiPageView({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string; space: string; pageId: string }>;
  searchParams: Promise<{ comment?: string | string[] }>;
}) {
  const { ws, space: spaceParam, pageId } = await params;
  const { comment } = await searchParams;
  const commentId = typeof comment === "string" ? comment : undefined;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [space, page, attachments, comments, members] = await Promise.all([
    getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    getPage(ctx, workspace.id, spaceParam, pageId).catch(() => notFound()),
    listForPage(ctx, pageId).catch(() => [] as AttachmentView[]),
    listPageComments(ctx, workspace.id, spaceParam, pageId, { commentId }).catch(() => ({
      roots: [] as PageCommentView[],
      nextCursor: null,
      closedCount: 0,
      closedAnchors: [],
      pinned: null,
      focus: null,
    })),
    workspaceService.listMembers(ctx, ws).catch(() => []),
  ]);
  const [nav, tc, t, locale, watch, linkTargets, backlinks, labels, starred, childPages, spaceLabels, uploadLimits] = await Promise.all([
    getTranslations("nav"),
    getTranslations("common"),
    getTranslations("wikiPage"),
    getLocale(),
    pageWatchState(ctx, workspace.id, space.key, page.id).catch(() => ({ watching: false, count: 0 })),
    // Page links resolve in one batched, ACL-filtered query; backlinks are already filtered too.
    // Enrichment failures must never turn a readable page into a 500.
    resolvePageLinks(ctx, workspace.id, pageLinkIdsFromJson(page.contentJson)).catch((error) => {
      console.error("wiki page links failed", error);
      return new Map();
    }),
    listPageBacklinks(ctx, workspace.id, space.key, page.id).catch(() => []),
    listPageLabels(ctx, workspace.id, space.key, page.id).catch(() => [] as string[]),
    pageStarred(ctx, workspace.id, page.id).catch(() => false),
    listChildPages(ctx, workspace.id, space.key, page.id).catch(() => []),
    listSpaceLabels(ctx, workspace.id, space.key).catch(() => []),
    getUploadLimitsSafe("comment"),
  ]);
  const pageLinks = pageLinkRenderMap(linkTargets, {
    workspaceSlug: ws,
    labels: {
      restricted: t("pageLinkRestricted"),
      deleted: t("pageLinkDeleted"),
      missing: t("pageLinkMissing"),
      archived: (title) => t("pageLinkArchived", { title }),
    },
  });

  // Only what the AI can read: a published page that is still in use.
  const chat =
    page.currentVersionId && !page.archived && !space.archived
      ? await pageChatConfig(ctx, workspace.id, space.id).catch((error) => {
          console.error("wiki page chat config failed", error);
          return null;
        })
      : null;

  const base = `/w/${ws}/wiki/${space.key}`;
  const breadcrumb = [
    { label: space.name, href: base },
    ...page.ancestors.map((ancestor) => ({ label: ancestor.title, href: `${base}/${ancestor.id}` })),
    { label: page.title },
  ];
  let initialHtml = "";
  try {
    initialHtml = renderWikiHtml(page.contentJson, {
      pageLinks,
      tocLabel: t("tocLabel"),
      childPagesLabel: t("childPagesLabel"),
      childPages: childPages.map((child) => ({ ...child, href: `${base}/${child.id}` })),
    });
  } catch (error) {
    console.error("wiki page render failed", error);
  }

  const view = (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name]} />
      <PageViewClient
        workspaceSlug={ws}
        workspaceId={workspace.id}
        spaceKey={space.key}
        spaceName={space.name}
        pageId={page.id}
        breadcrumb={breadcrumb}
        title={page.title}
        initialHtml={initialHtml}
        version={page.versionNumber ?? 0}
        editor={page.editor?.name || tc("unknown")}
        editorId={page.editor?.id}
        updated={formatCommentTime(page.updatedAt, locale)}
        updatedAt={page.updatedAt}
        updatedTitle={formatDateTime(page.updatedAt, locale)}
        archived={page.archived}
        canEdit={page.canEdit}
        canManage={space.access === "admin"}
        ownerId={page.owner?.id ?? null}
        ownerName={page.owner?.name || null}
        verificationState={page.verificationState}
        verifiedDateLabel={page.verifiedAt ? formatDate(page.verifiedAt, locale) : null}
        canClearVerification={page.owner?.id === ctx.userId || space.access === "admin"}
        watching={watch.watching}
        watchCount={watch.count}
        starred={starred}
        inheritSpaceAccess={page.inheritSpaceAccess}
        pagePermissions={page.pagePermissions}
        viewCount={page.viewCount}
        reactions={page.reactions}
        members={members.map((member) => ({ id: member.id, name: member.name, email: member.email }))}
        hasDraft={page.hasDraft}
        relatedTickets={page.tickets}
        backlinks={backlinks}
        labels={labels}
        attachments={attachments}
        spaceLabels={spaceLabels.map((entry) => entry.label)}
        commentMaxFiles={uploadLimits.maxFiles}
        comments={comments.roots}
        commentsNextCursor={comments.nextCursor}
        commentsClosedCount={comments.closedCount}
        commentsClosedAnchors={comments.closedAnchors}
        commentsFocus={comments.focus}
        commentsPinned={comments.pinned}
        currentUserId={ctx.userId}
      />
    </>
  );

  if (!chat) return view;

  return (
    <ProjectChatLayout
      key={chat.projectId ?? "none"}
      workspaceId={workspace.id}
      workspaceSlug={ws}
      locale={locale === "ja" ? "ja" : "en"}
      {...chat}
    >
      <ProjectChatPanel workspaceSlug={ws} projectKey={chat.projectKey} subject={{ kind: "page", id: page.id, label: page.title }} />
      {view}
    </ProjectChatLayout>
  );
}
