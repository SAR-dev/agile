import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PrintView } from "@/components/wiki/print-view";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { getPage } from "@/lib/wiki/read-model";
import { renderWikiHtml } from "@/lib/wiki/render-html";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

export default async function WikiPagePrint({ params }: { params: Promise<{ ws: string; space: string; pageId: string }> }) {
  const { ws, space: spaceParam, pageId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const page = await getPage(ctx, workspace.id, spaceParam, pageId).catch(() => notFound());
  const [tc, locale] = await Promise.all([getTranslations("common"), getLocale()]);
  const byline = `${page.editor?.name ?? tc("unknown")} · ${formatDate(page.updatedAt, locale)}`;

  return <PrintView title={page.title} byline={byline} initialHtml={renderWikiHtml(page.contentJson)} />;
}
