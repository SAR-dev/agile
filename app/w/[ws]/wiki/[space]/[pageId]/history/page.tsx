import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { formatDateTime } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { listDrafts } from "@/lib/wiki/drafts";
import { getPage } from "@/lib/wiki/read-model";
import { getSpace } from "@/lib/wiki/spaces";
import type { VersionView } from "@/lib/wiki/types";
import { listVersions } from "@/lib/wiki/versions";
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
    getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    getPage(ctx, workspace.id, spaceParam, pageId, { countView: false }).catch(() => notFound()),
    listVersions(ctx, workspace.id, spaceParam, pageId).catch(() => [] as VersionView[]),
  ]);
  const [t, nav, locale] = await Promise.all([getTranslations("wikiPage"), getTranslations("nav"), getLocale()]);

  const history: HistoryVersion[] = versions.map((version, index) => ({
    id: version.id,
    versionNumber: version.versionNumber,
    label: t("versionLabel", { number: version.versionNumber }),
    savedAt: formatDateTime(version.createdAt, locale),
    authorId: version.authorId,
    author: version.author,
    authorAvatarUrl: version.authorAvatarUrl ?? null,
    summary: version.message ?? undefined,
    current: index === 0,
  }));

  const drafts = page.canEdit
    ? (await listDrafts(ctx, workspace.id, space.key, page.id).catch(() => [])).map((draft) => ({
        ...draft,
        updatedAt: formatDateTime(draft.updatedAt, locale),
      }))
    : [];

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name, page.title, t("history")]} />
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
        drafts={drafts}
      />
    </>
  );
}
