import { notFound, redirect } from "next/navigation";
import type * as React from "react";
import { WikiSpaceShell } from "@/components/wiki/wiki-space-shell";
import { getCtx } from "@/lib/permissions/ctx";
import { listTreeNav } from "@/lib/wiki/pages";
import { loadSpace, toSpaceView } from "@/lib/wiki/shared";
import type { PageNavTree } from "@/lib/wiki/types";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

/**
 * Shared by every route of a wiki space. Loads the slim page tree once and hands it to the
 * shell sidebar; layouts do not re-render on navigation, so moving between pages of a space
 * does not query the tree again. A tree mutation calls `refreshWorkspacePages()`, which
 * revalidates this layout and brings fresh nodes. A space the viewer cannot open gets an
 * empty tree here; the page behind it answers with the 404.
 */
export default async function WikiSpaceLayout({
  params,
  children,
}: {
  params: Promise<{ ws: string; space: string }>;
  children: React.ReactNode;
}) {
  const { ws, space: spaceParam } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [navTree, space] = await Promise.all([
    listTreeNav(ctx, workspace.id, spaceParam).catch((): PageNavTree => ({ nodes: [], lazy: false })),
    // Name, key and access only: the pages behind this layout load the full space themselves.
    loadSpace(ctx, workspace.id, spaceParam)
      .then((row) => toSpaceView(ctx, { ...row, pageCount: 0 }))
      .catch(() => null),
  ]);

  return (
    <WikiSpaceShell
      workspaceSlug={ws}
      workspaceId={workspace.id}
      spaceKey={space?.key ?? spaceParam}
      spaceName={space?.name ?? spaceParam}
      nodes={navTree.nodes}
      lazy={navTree.lazy}
      canEdit={space?.access === "edit" || space?.access === "admin"}
    >
      {children}
    </WikiSpaceShell>
  );
}
