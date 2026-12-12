import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import type { WikiTemplate } from "@/components/wiki/template-picker";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { listTree } from "@/lib/wiki/pages";
import { getSpace } from "@/lib/wiki/spaces";
import { listTemplates } from "@/lib/wiki/templates";
import type { PageNode } from "@/lib/wiki/types";
import { spaceWatchState } from "@/lib/wiki/watch";
import * as workspaceService from "@/lib/workspaces/service";
import { type OverviewPage, SpaceOverviewClient } from "./space-overview-client";

export const instant = false;

function templateIcon(name: string): WikiTemplate["icon"] {
  const lower = name.toLowerCase();
  if (lower.includes("meeting") || lower.includes("retro")) return "meeting";
  if (lower.includes("decision")) return "decision";
  if (lower.includes("roadmap") || lower.includes("plan")) return "roadmap";
  return "page";
}

export default async function SpaceOverviewPage({ params }: { params: Promise<{ ws: string; space: string }> }) {
  const { ws, space: spaceParam } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [space, tree, templates, nav, tc, locale] = await Promise.all([
    getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    listTree(ctx, workspace.id, spaceParam).catch(() => [] as PageNode[]),
    listTemplates(ctx, workspace.id),
    getTranslations("nav"),
    getTranslations("common"),
    getLocale(),
  ]);
  const spaceWatch = await spaceWatchState(ctx, workspace.id, space.key).catch(() => ({ watching: false, count: 0 }));

  const pages: OverviewPage[] = tree.map((node) => ({
    id: node.id,
    title: node.title,
    parentId: node.parentId ?? undefined,
    archived: node.archived,
    verificationState: node.verificationState,
    excerpt: node.excerpt ?? "",
    author: node.editor?.name ?? tc("unknown"),
    authorId: node.editor?.id ?? "",
    updated: formatDate(node.updatedAt, locale),
    updatedAt: node.updatedAt,
  }));
  const templateItems: WikiTemplate[] = templates.map((template) => ({
    id: template.id,
    title: template.name,
    description: template.description ?? "",
    icon: templateIcon(template.name),
  }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("wiki"), space.name]} />
      <SpaceOverviewClient
        workspaceSlug={ws}
        workspaceId={workspace.id}
        spaceKey={space.key}
        spaceName={space.name}
        description={space.description ?? ""}
        pages={pages}
        templates={templateItems}
        canEdit={space.access === "edit" || space.access === "admin"}
        canManage={space.access === "admin"}
        watching={spaceWatch.watching}
        watchCount={spaceWatch.count}
      />
    </>
  );
}
