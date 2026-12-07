import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { formatDateTime } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as wikiService from "@/lib/wiki/service";
import * as workspaceService from "@/lib/workspaces/service";
import { HistoryClient, type HistoryVersion } from "./history-client";

export const instant = false;

export default async function WikiPageHistory({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string; space: string; pageId: string }>;
  searchParams: Promise<{ v?: string }>;
}) {
  const { ws, space: spaceParam, pageId } = await params;
  const { v: versionParam } = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [space, page, versions] = await Promise.all([
    wikiService.getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    wikiService.getPage(ctx, workspace.id, spaceParam, pageId).catch(() => notFound()),
    wikiService.listVersions(ctx, workspace.id, spaceParam, pageId).catch(() => [] as wikiService.VersionView[]),
  ]);

  const history: HistoryVersion[] = versions.map((version, index) => ({
    id: version.id,
    versionNumber: version.versionNumber,
    label: `Version ${version.versionNumber}`,
    savedAt: formatDateTime(version.createdAt),
    authorId: version.authorId,
    author: version.author,
    summary: version.message ?? undefined,
    current: index === 0,
  }));

  return (
    <AppFrame
      workspace={{
        slug: workspace.slug,
        name: workspace.name,
        initials: workspace.name.slice(0, 2).toUpperCase(),
        role: workspace.role,
      }}
      section="wiki-space"
      spaceKey={space.key}
      breadcrumb={[workspace.name, "Wiki", space.name, page.title, "History"]}
    >
      <HistoryClient
        workspaceSlug={ws}
        workspaceId={workspace.id}
        spaceKey={space.key}
        pageId={page.id}
        pageTitle={page.title}
        canEdit={page.canEdit}
        initialVersionId={versionParam ?? undefined}
        currentContentJson={page.contentJson}
        versions={history}
      />
    </AppFrame>
  );
}
