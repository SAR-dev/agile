"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createPageAction, movePageAction } from "@/app/actions/wiki-pages";
import { type DropPosition, PageTree, type PageTreeNode } from "@/components/wiki/page-tree";

export type TreePage = {
  id: string;
  title: string;
  parentId?: string;
  archived: boolean;
  verificationState?: import("@/lib/wiki/verification-state").VerificationState;
};

/** Build the nested tree from flat pages, skipping archived pages and orphaned children. */
export function buildTree(pages: TreePage[]): PageTreeNode[] {
  const visible = pages.filter((page) => !page.archived);
  const ids = new Set(visible.map((page) => page.id));
  const nodes = new Map<string, PageTreeNode>(
    visible.map((page) => [page.id, { id: page.id, title: page.title, verificationState: page.verificationState }]),
  );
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
  workspaceId: string;
  spaceKey: string;
  pages: TreePage[];
  canEdit: boolean;
  activeId?: string;
  className?: string;
};

export function SpaceTreeClient({ workspaceSlug, workspaceId, spaceKey, pages, canEdit, activeId, className }: SpaceTreeClientProps) {
  const router = useRouter();
  const t = useTranslations("wikiSpace");
  const tc = useTranslations("common");
  const [adding, setAdding] = React.useState(false);
  const [moving, setMoving] = React.useState(false);
  const nodes = React.useMemo(() => buildTree(pages), [pages]);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;

  const addPage = async (parentId?: string) => {
    if (adding) return;
    setAdding(true);
    const result = await createPageAction({ workspaceId, spaceKey, title: tc("untitledPage"), parentId: parentId ?? null });
    if (!result.ok) {
      setAdding(false);
      toast.error(result.error.message);
      return;
    }
    toast.success(t("pageCreated"));
    router.push(`${base}/${result.data.id}/edit`);
  };

  const move = async (dragId: string, targetId: string, position: DropPosition) => {
    if (moving) return;
    const target = pages.find((page) => page.id === targetId);
    if (!target) return;
    const targetParent = target.parentId ?? null;
    let parentId: string | null = null;
    let beforeId: string | null = null;
    if (position === "inside") {
      parentId = targetId;
    } else if (position === "before") {
      parentId = targetParent;
      beforeId = targetId;
    } else {
      parentId = targetParent;
      const siblings = pages.filter((page) => !page.archived && (page.parentId ?? null) === targetParent);
      const index = siblings.findIndex((page) => page.id === targetId);
      beforeId = siblings[index + 1]?.id ?? null;
    }
    setMoving(true);
    const result = await movePageAction({ workspaceId, spaceKey, pageId: dragId, parentId, beforeId });
    setMoving(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("pageMoved"));
    router.refresh();
  };

  return (
    <PageTree
      nodes={nodes}
      activeId={activeId}
      busy={adding || moving}
      className={className}
      onSelect={(id) => router.push(`${base}/${id}`)}
      onAddPage={canEdit ? addPage : undefined}
      onMove={canEdit ? move : undefined}
    />
  );
}
