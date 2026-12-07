import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import type { WikiTemplate } from "@/components/wiki/template-picker";
import { formatDate } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as wikiService from "@/lib/wiki/service";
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

  const [space, tree, templates] = await Promise.all([
    wikiService.getSpace(ctx, workspace.id, spaceParam).catch(() => notFound()),
    wikiService.listTree(ctx, workspace.id, spaceParam).catch(() => [] as wikiService.PageNode[]),
    wikiService.listTemplates(ctx, workspace.id),
  ]);

  const pages: OverviewPage[] = tree.map((node) => ({
    id: node.id,
    title: node.title,
    parentId: node.parentId ?? undefined,
    archived: node.archived,
    excerpt: node.excerpt ?? "",
    author: node.editor?.name ?? "Unknown",
    authorId: node.editor?.id ?? "",
    updated: formatDate(node.updatedAt),
    updatedAt: node.updatedAt,
  }));
  const templateItems: WikiTemplate[] = templates.map((template) => ({
    id: template.id,
    title: template.name,
    description: template.description ?? "",
    icon: templateIcon(template.name),
  }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="wiki-space"
      spaceKey={space.key}
      breadcrumb={[workspace.name, "Wiki", space.name]}
    >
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
      />
    </AppFrame>
  );
}
