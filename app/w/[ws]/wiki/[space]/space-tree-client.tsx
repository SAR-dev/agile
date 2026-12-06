"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { PageTree, type PageTreeNode } from "@/components/wiki/page-tree";

export type TreePage = { id: string; title: string; parentId?: string; archived: boolean };

/** Build the nested tree from flat mock pages, skipping archived pages and orphaned children. */
export function buildTree(pages: TreePage[]): PageTreeNode[] {
  const visible = pages.filter((page) => !page.archived);
  const ids = new Set(visible.map((page) => page.id));
  const nodes = new Map<string, PageTreeNode>(visible.map((page) => [page.id, { id: page.id, title: page.title }]));
  const roots: PageTreeNode[] = [];

  for (const page of visible) {
    const node = nodes.get(page.id);
    if (!node) continue;
    const parent = page.parentId && ids.has(page.parentId) ? nodes.get(page.parentId) : undefined;
    if (parent) parent.children = [...(parent.children ?? []), node];
    else roots.push(node);
  }
  return roots;
}

type SpaceTreeClientProps = {
  workspaceSlug: string;
  spaceKey: string;
  pages: TreePage[];
  activeId?: string;
  className?: string;
};

export function SpaceTreeClient({ workspaceSlug, spaceKey, pages, activeId, className }: SpaceTreeClientProps) {
  const router = useRouter();
  const nodes = React.useMemo(() => buildTree(pages), [pages]);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;

  return (
    <PageTree
      nodes={nodes}
      activeId={activeId}
      className={className}
      onSelect={(id) => router.push(`${base}/${id}`)}
      onAddPage={(parentId) => {
        router.push(`${base}/new/edit${parentId ? `?parent=${parentId}` : ""}`);
        toast.success(parentId ? "New subpage started" : "New page started");
      }}
      onMove={() => toast.success("Page moved in the tree")}
    />
  );
}
