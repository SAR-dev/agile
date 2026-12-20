import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { PageIndex } from "@/components/wiki/page-index";
import { getCtx } from "@/lib/permissions/ctx";
import { indexSpacePages, type PageIndexSort } from "@/lib/wiki/page-index";
import { getSpace } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string; space: string }>;
  searchParams: Promise<{ q?: string; sort?: string; page?: string }>;
};

export const instant = false;

/** Every page of one space, searchable and sorted (the overview only shows recent ones). */
export default async function SpacePagesIndex({ params, searchParams }: Props) {
  const { ws, space: spaceParam } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const space = await getSpace(ctx, workspace.id, spaceParam).catch(() => notFound());
  const [nav, t, locale] = await Promise.all([getTranslations("nav"), getTranslations("wikiPage"), getLocale()]);
  const result = await indexSpacePages(ctx, workspace.id, space.key, {
    q: query.q,
    sort: query.sort as PageIndexSort | undefined,
    page: Number(query.page) || 1,
  });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name, t("allPages")]} />
      <PageIndex
        title={t("allPages")}
        hint={t("allPagesHint", { space: space.name })}
        workspaceSlug={ws}
        base={`/w/${ws}/wiki/${space.key}/pages`}
        result={result}
        locale={locale}
      />
    </>
  );
}
