import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { PageIndex } from "@/components/wiki/page-index";
import { getCtx } from "@/lib/permissions/ctx";
import { indexWorkspacePages, type PageIndexSort } from "@/lib/wiki/page-index";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string }>;
  searchParams: Promise<{ q?: string; sort?: string; page?: string }>;
};

export const instant = false;

/** Every page of the workspace, across spaces: the wiki-wide directory. */
export default async function WorkspacePagesIndex({ params, searchParams }: Props) {
  const { ws } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [nav, t, locale] = await Promise.all([getTranslations("nav"), getTranslations("wikiPage"), getLocale()]);
  const result = await indexWorkspacePages(ctx, workspace.id, {
    q: query.q,
    sort: query.sort as PageIndexSort | undefined,
    page: Number(query.page) || 1,
  });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), t("allPages")]} />
      <PageIndex
        title={t("allPages")}
        hint={t("allPagesWorkspaceHint")}
        workspaceSlug={ws}
        base={`/w/${ws}/wiki/pages`}
        result={result}
        locale={locale}
        showSpace
      />
    </>
  );
}
