import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import * as aiSettings from "@/lib/ai/settings-service";
import { formatDate } from "@/lib/format/date";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { pageLinkIdsFromJson } from "@/lib/wiki/content";
import { getDraft } from "@/lib/wiki/drafts";
import { resolvePageLinks } from "@/lib/wiki/page-links";
import { getPage } from "@/lib/wiki/read-model";
import { getSpace } from "@/lib/wiki/spaces";
import { wikiTemplateIcon } from "@/lib/wiki/template-icon";
import { listTemplates } from "@/lib/wiki/templates";
import type { TemplateView } from "@/lib/wiki/types";
import * as workspaceService from "@/lib/workspaces/service";
import { PageEditorClient } from "./page-editor-client";

export const instant = false;

export default async function WikiPageEditor({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string; space: string; pageId: string }>;
  searchParams: Promise<{ template?: string }>;
}) {
  const { ws, space: spaceParam, pageId } = await params;
  const { template: templateParam } = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [space, page, draft, templates] = await Promise.all([
    getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    getPage(ctx, workspace.id, spaceParam, pageId, { countView: false }).catch(() => notFound()),
    getDraft(ctx, workspace.id, spaceParam, pageId),
    listTemplates(ctx, workspace.id).catch(() => [] as TemplateView[]),
  ]);
  if (!page.canEdit) notFound();
  const aiConfig = await aiSettings.getSettings(workspace.id);
  const [nav, t, tc, locale] = await Promise.all([
    getTranslations("nav"),
    getTranslations("wikiPage"),
    getTranslations("common"),
    getLocale(),
  ]);

  // Seed order: the user's draft, then a template (only before the first
  // published version), then the published content.
  const template = templateParam && page.versionNumber === null ? (templates.find((item) => item.id === templateParam) ?? null) : null;
  const initialContentJson = draft?.contentJson ?? template?.contentJson ?? page.contentJson;
  const baseVersionId = draft?.baseVersionId ?? page.currentVersionId;
  // Saved page links resolve here, once, so the editor never queries per link.
  const initialPageLinks = await resolvePageLinks(ctx, workspace.id, pageLinkIdsFromJson(initialContentJson));

  const base = `/w/${ws}/wiki/${space.key}`;
  const breadcrumb = [
    { label: space.name, href: base },
    ...page.ancestors.map((ancestor) => ({ label: ancestor.title, href: `${base}/${ancestor.id}` })),
    { label: page.title, href: `${base}/${page.id}` },
  ];

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name, page.title, t("edit")]} />
      <PageEditorClient
        workspaceSlug={ws}
        workspaceId={workspace.id}
        spaceKey={space.key}
        spaceName={space.name}
        pageId={page.id}
        title={draft?.title ?? page.title}
        initialContentJson={initialContentJson}
        publishedContentJson={page.contentJson}
        baseVersionId={baseVersionId}
        version={page.versionNumber ?? 0}
        editor={page.editor?.name || tc("unknown")}
        updated={formatDate(page.updatedAt, locale)}
        hasDraft={Boolean(draft)}
        breadcrumb={breadcrumb}
        aiEnabled={aiConfig.enabled && can(ctx, "ai:use", { workspaceId: workspace.id })}
        canSaveTemplate={can(ctx, "workspace:manage", { workspaceId: workspace.id })}
        initialPageLinks={Object.fromEntries(initialPageLinks)}
        templates={templates.map((template) => ({
          id: template.id,
          name: template.name,
          description: template.description,
          icon: wikiTemplateIcon(template.name),
          contentJson: template.contentJson,
        }))}
      />
    </>
  );
}
