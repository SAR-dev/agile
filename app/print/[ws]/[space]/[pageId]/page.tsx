import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PrintView } from "@/components/wiki/print-view";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { pageLinkIdsFromJson } from "@/lib/wiki/content";
import { listChildPages } from "@/lib/wiki/macros";
import { resolvePageLinks } from "@/lib/wiki/page-links";
import { getPage } from "@/lib/wiki/read-model";
import { pageLinkRenderMap, renderWikiHtml } from "@/lib/wiki/render-html";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

export default async function WikiPagePrint({ params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  const { ws, space: spaceParam, pageId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  // Printing is not a read of the page: it never counts as a view.
  const page = await getPage(ctx, workspace.id, spaceParam, pageId, { countView: false }).catch(() => notFound());
  const [tc, t, locale, linkTargets, childPages] = await Promise.all([
    getTranslations("common"),
    getTranslations("wikiPage"),
    getLocale(),
    resolvePageLinks(ctx, workspace.id, pageLinkIdsFromJson(page.contentJson)),
    listChildPages(ctx, workspace.id, spaceParam, page.id).catch(() => []),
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
  const byline = `${page.editor?.name || tc("unknown")} · ${formatDate(page.updatedAt, locale)}`;

  return (
    <PrintView
      title={page.title}
      byline={byline}
      initialHtml={renderWikiHtml(page.contentJson, {
        pageLinks,
        tocLabel: t("tocLabel"),
        childPagesLabel: t("childPagesLabel"),
        childPages: childPages.map((child) => ({ ...child, href: `/w/${ws}/wiki/${spaceParam}/${child.id}` })),
      })}
    />
  );
}
