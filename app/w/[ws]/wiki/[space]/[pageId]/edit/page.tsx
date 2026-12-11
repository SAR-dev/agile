import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import * as aiSettings from "@/lib/ai/settings-service";
import { formatDate } from "@/lib/format/date";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { getDraft } from "@/lib/wiki/drafts";
import { listTree } from "@/lib/wiki/pages";
import { getPage } from "@/lib/wiki/read-model";
import { getSpace } from "@/lib/wiki/spaces";
import { listTemplates } from "@/lib/wiki/templates";
import type { PageNode, TemplateView } from "@/lib/wiki/types";
import * as workspaceService from "@/lib/workspaces/service";
import { PageEditorClient } from "./page-editor-client";

function templateIcon(name: string): "page" | "meeting" | "decision" | "roadmap" {
  const lower = name.toLowerCase();
  if (lower.includes("meeting") || lower.includes("retro")) return "meeting";
  if (lower.includes("decision")) return "decision";
  if (lower.includes("roadmap") || lower.includes("plan")) return "roadmap";
  return "page";
}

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

  const [space, page, tree, draft, templates] = await Promise.all([
    getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    getPage(ctx, workspace.id, spaceParam, pageId).catch(() => notFound()),
    listTree(ctx, workspace.id, spaceParam).catch(() => [] as PageNode[]),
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
        editor={page.editor?.name ?? tc("unknown")}
        updated={formatDate(page.updatedAt, locale)}
        hasDraft={Boolean(draft)}
        aiEnabled={aiConfig.enabled && can(ctx, "ai:use", { workspaceId: workspace.id })}
        canSaveTemplate={can(ctx, "workspace:manage", { workspaceId: workspace.id })}
        templates={templates.map((template) => ({
          id: template.id,
          name: template.name,
          description: template.description,
          icon: templateIcon(template.name),
          contentJson: template.contentJson,
        }))}
        pages={tree.map((node) => ({ id: node.id, title: node.title, parentId: node.parentId ?? undefined, archived: node.archived }))}
      />
    </>
  );
}
