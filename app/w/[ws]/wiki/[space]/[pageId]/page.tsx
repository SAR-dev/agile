import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import * as attachmentsService from "@/lib/attachments/service";
import { formatDate } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as wikiService from "@/lib/wiki/service";
import * as workspaceService from "@/lib/workspaces/service";
import { PageViewClient } from "./page-view-client";

export const instant = false;

export default async function WikiPageView({ params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  const { ws, space: spaceParam, pageId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [space, page, tree, attachments, comments] = await Promise.all([
    wikiService.getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    wikiService.getPage(ctx, workspace.id, spaceParam, pageId).catch(() => notFound()),
    wikiService.listTree(ctx, workspace.id, spaceParam).catch(() => [] as wikiService.PageNode[]),
    attachmentsService.listForPage(ctx, pageId).catch(() => [] as attachmentsService.AttachmentView[]),
    wikiService.listPageComments(ctx, workspace.id, spaceParam, pageId).catch(() => [] as wikiService.PageCommentView[]),
  ]);

  const base = `/w/${ws}/wiki/${space.key}`;
  const breadcrumb = [
    { label: space.name, href: base },
    ...page.ancestors.map((ancestor) => ({ label: ancestor.title, href: `${base}/${ancestor.id}` })),
    { label: page.title },
  ];

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="wiki-space"
      spaceKey={space.key}
      breadcrumb={[workspace.name, "Wiki", space.name]}
    >
      <PageViewClient
        workspaceSlug={ws}
        workspaceId={workspace.id}
        spaceKey={space.key}
        spaceName={space.name}
        pageId={page.id}
        breadcrumb={breadcrumb}
        title={page.title}
        contentJson={page.contentJson}
        version={page.versionNumber ?? 0}
        editor={page.editor?.name ?? "Unknown"}
        updated={formatDate(page.updatedAt)}
        archived={page.archived}
        canEdit={page.canEdit}
        canManage={space.access === "admin"}
        hasDraft={page.hasDraft}
        pages={tree.map((node) => ({ id: node.id, title: node.title, parentId: node.parentId ?? undefined, archived: node.archived }))}
        relatedIssues={page.issues}
        attachments={attachments.map((file) => ({
          id: file.id,
          name: file.name,
          sizeBytes: file.sizeBytes,
          kind: file.kind,
          downloadUrl: file.downloadUrl,
          uploader: file.uploadedBy.name,
          uploaderId: file.uploadedBy.id,
        }))}
        parents={tree.filter((node) => node.id !== page.id && !node.archived).map((node) => ({ id: node.id, title: node.title }))}
        comments={comments}
        currentUserId={ctx.userId}
      />
    </AppFrame>
  );
}
