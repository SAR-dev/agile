import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { PageViewClient } from "@/components/wiki/page-view";
import { listForPage } from "@/lib/attachments/list";
import type { AttachmentView } from "@/lib/attachments/types";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { listPageComments } from "@/lib/wiki/page-comments";
import { listTree } from "@/lib/wiki/pages";
import { getPage } from "@/lib/wiki/read-model";
import { renderWikiHtml } from "@/lib/wiki/render-html";
import { getSpace } from "@/lib/wiki/spaces";
import type { PageCommentView, PageNode } from "@/lib/wiki/types";
import { pageWatchState } from "@/lib/wiki/watch";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

export default async function WikiPageView({ params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  const { ws, space: spaceParam, pageId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [space, page, tree, attachments, comments, members] = await Promise.all([
    getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    getPage(ctx, workspace.id, spaceParam, pageId).catch(() => notFound()),
    listTree(ctx, workspace.id, spaceParam).catch(() => [] as PageNode[]),
    listForPage(ctx, pageId).catch(() => [] as AttachmentView[]),
    listPageComments(ctx, workspace.id, spaceParam, pageId).catch(() => [] as PageCommentView[]),
    workspaceService.listMembers(ctx, ws).catch(() => []),
  ]);
  const [nav, tc, locale, watch] = await Promise.all([
    getTranslations("nav"),
    getTranslations("common"),
    getLocale(),
    pageWatchState(ctx, workspace.id, space.key, page.id).catch(() => ({ watching: false, count: 0 })),
  ]);

  const base = `/w/${ws}/wiki/${space.key}`;
  const breadcrumb = [
    { label: space.name, href: base },
    ...page.ancestors.map((ancestor) => ({ label: ancestor.title, href: `${base}/${ancestor.id}` })),
    { label: page.title },
  ];

  return (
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
        initialHtml={renderWikiHtml(page.contentJson)}
        version={page.versionNumber ?? 0}
        editor={page.editor?.name || tc("unknown")}
        updated={formatDate(page.updatedAt, locale)}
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
        inheritSpaceAccess={page.inheritSpaceAccess}
        pagePermissions={page.pagePermissions}
        viewCount={page.viewCount}
        reactions={page.reactions}
        members={members.map((member) => ({ id: member.id, name: member.name, email: member.email }))}
        hasDraft={page.hasDraft}
        pages={tree.map((node) => ({
          id: node.id,
          title: node.title,
          parentId: node.parentId ?? undefined,
          archived: node.archived,
          verificationState: node.verificationState,
        }))}
        relatedIssues={page.issues}
        attachments={attachments.map((file) => ({
          id: file.id,
          name: file.name,
          sizeBytes: file.sizeBytes,
          kind: file.kind,
          downloadUrl: file.downloadUrl,
          uploader: file.uploadedBy.name,
          uploaderId: file.uploadedBy.id,
          uploaderAvatarUrl: file.uploadedBy.avatarUrl ?? null,
          processingStatus: file.processingStatus,
        }))}
        parents={tree.filter((node) => node.id !== page.id && !node.archived).map((node) => ({ id: node.id, title: node.title }))}
        comments={comments}
        currentUserId={ctx.userId}
      />
    </>
  );
}
