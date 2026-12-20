"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archivePageAction, createPageAction, movePageAction, treeBranchAction, treeChildrenAction } from "@/app/actions/wiki-pages";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { type DropPosition, PageTree, type PageTreeNode } from "@/components/wiki/page-tree";
import { RenamePageDialog } from "@/components/wiki/rename-page-dialog";
import type { PageNavNode } from "@/lib/wiki/types";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `/w/acme/wiki/ENG/<pageId>/edit` → `<pageId>`; undefined on the overview, review and settings routes. */
export function pageIdFromPath(pathname: string): string | undefined {
  const [root, , area, , id] = pathname.split("/").filter(Boolean);
  return root === "w" && area === "wiki" && id && UUID.test(id) ? id : undefined;
}

/**
 * Build the nested tree from flat nav nodes. Archived pages are skipped (their children
 * surface as roots, as before) and so are children whose parent is not in the list.
 * `loadedParents` tells a lazy tree which expanders still have to fetch their children.
 */
export function buildTree(nodes: PageNavNode[], loadedParents?: ReadonlySet<string>): PageTreeNode[] {
  const visible = nodes.filter((node) => !node.archived);
  const ids = new Set(visible.map((node) => node.id));
  const built = new Map<string, PageTreeNode>(
    visible.map((node) => [
      node.id,
      {
        id: node.id,
        title: node.title,
        restricted: node.restricted,
        lazy: Boolean(loadedParents) && node.hasChildren && !loadedParents?.has(node.id),
      },
    ]),
  );
  const roots: PageTreeNode[] = [];
  for (const node of visible) {
    const current = built.get(node.id);
    if (!current) continue;
    const parent = node.parentId && ids.has(node.parentId) ? built.get(node.parentId) : undefined;
    if (parent) parent.children = [...(parent.children ?? []), current];
    else roots.push(current);
  }
  // A node that already has loaded children is no longer "lazy".
  for (const node of built.values()) if (node.children?.length) node.lazy = false;
  return roots;
}

/** Add `incoming` to `current`, replacing rows with the same id. */
export function mergeNavNodes(current: PageNavNode[], incoming: PageNavNode[]): PageNavNode[] {
  const byId = new Map(current.map((node) => [node.id, node]));
  for (const node of incoming) byId.set(node.id, node);
  return [...byId.values()];
}

type SpaceTreeClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  /** Slim nodes from `listTreeNav`. */
  nodes: PageNavNode[];
  /** Large space: only two levels arrived, the rest loads on expand. */
  lazy?: boolean;
  canEdit: boolean;
  /** Called after navigating (the mobile drawer closes itself here). */
  onNavigate?: () => void;
  className?: string;
};

/** The wiki page tree: the shell sidebar renders it from `xl`, the "Pages" drawer below. */
export function SpaceTreeClient({
  workspaceSlug,
  workspaceId,
  spaceKey,
  nodes: initialNodes,
  lazy = false,
  canEdit,
  onNavigate,
  className,
}: SpaceTreeClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("wikiSpace");
  const tp = useTranslations("wikiPage");
  const tc = useTranslations("common");
  const [adding, setAdding] = React.useState(false);
  const [moving, setMoving] = React.useState(false);
  const [renaming, setRenaming] = React.useState<PageTreeNode | null>(null);
  const [archiving, setArchiving] = React.useState<PageTreeNode | null>(null);
  const [archiveBusy, setArchiveBusy] = React.useState(false);
  const [nodes, setNodes] = React.useState(initialNodes);
  // Parents whose children are all in `nodes`. In a whole tree that is everyone; in a lazy tree, the roots to start with.
  const [loadedParents, setLoadedParents] = React.useState<ReadonlySet<string>>(() => rootIds(initialNodes));
  const requested = React.useRef(new Set<string>());
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const activeId = pageIdFromPath(pathname);

  // A tree mutation revalidates the layout, which hands down fresh nodes: start over from them.
  const [seenInitial, setSeenInitial] = React.useState(initialNodes);
  if (seenInitial !== initialNodes) {
    setSeenInitial(initialNodes);
    setNodes(initialNodes);
    setLoadedParents(rootIds(initialNodes));
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new `initialNodes` is the signal to forget what was requested.
  React.useEffect(() => {
    requested.current = new Set();
  }, [initialNodes]);

  const tree = React.useMemo(() => buildTree(nodes, lazy ? loadedParents : undefined), [nodes, lazy, loadedParents]);

  const loadChildren = React.useCallback(
    async (parentId: string) => {
      const result = await treeChildrenAction({ workspaceId, spaceKey, parentId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setNodes((current) => mergeNavNodes(current, result.data));
      setLoadedParents((current) => new Set(current).add(parentId));
    },
    [workspaceId, spaceKey],
  );

  // Lazy trees: make the page being read reachable, and re-open branches that were open before a refresh.
  React.useEffect(() => {
    if (!lazy) return;
    const known = new Set(nodes.map((node) => node.id));
    if (activeId && !known.has(activeId) && !requested.current.has(activeId)) {
      requested.current.add(activeId);
      void treeBranchAction({ workspaceId, spaceKey, pageId: activeId }).then((result) => {
        if (!result.ok) return;
        setNodes((current) => mergeNavNodes(current, result.data));
        setLoadedParents(
          (current) =>
            new Set([...current, activeId, ...result.data.map((node) => node.parentId).filter((id): id is string => id !== null)]),
        );
      });
    }
  }, [lazy, nodes, activeId, workspaceId, spaceKey]);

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
    onNavigate?.();
  };

  const copyLink = async (node: PageTreeNode) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${base}/${node.id}`);
      toast.success(tc("copied"));
    } catch {
      toast.error(tc("copyFailed"));
    }
  };

  const archivePage = async () => {
    if (!archiving || archiveBusy) return;
    setArchiveBusy(true);
    const result = await archivePageAction({ workspaceId, spaceKey, pageId: archiving.id });
    setArchiveBusy(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(tp("pageArchived"));
    setArchiving(null);
    router.refresh();
  };

  const move = async (dragId: string, targetId: string, position: DropPosition) => {
    if (moving) return;
    const target = nodes.find((node) => node.id === targetId);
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
      const siblings = nodes.filter((node) => !node.archived && (node.parentId ?? null) === targetParent);
      const index = siblings.findIndex((node) => node.id === targetId);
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
    <>
      <PageTree
        nodes={tree}
        activeId={activeId}
        busy={adding || moving}
        className={className}
        storageKey={`${workspaceId}:${spaceKey}`}
        hrefFor={(id) => `${base}/${id}`}
        onAddPage={canEdit ? addPage : undefined}
        onRename={canEdit ? (node) => setRenaming(node) : undefined}
        onCopyLink={copyLink}
        onArchive={canEdit ? (node) => setArchiving(node) : undefined}
        onMove={canEdit ? move : undefined}
        onLoadChildren={lazy ? loadChildren : undefined}
      />
      <RenamePageDialog
        open={renaming !== null}
        onOpenChange={(open) => {
          if (!open) setRenaming(null);
        }}
        workspaceId={workspaceId}
        spaceKey={spaceKey}
        pageId={renaming?.id ?? ""}
        initialTitle={renaming?.title ?? ""}
      />
      <AlertDialog
        open={archiving !== null}
        onOpenChange={(open) => {
          if (!open && !archiveBusy) setArchiving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{tp("archiveTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{tp("archiveBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiveBusy}>{tp("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={archiveBusy}
              aria-busy={archiveBusy || undefined}
              onClick={(event) => {
                event.preventDefault();
                void archivePage();
              }}
            >
              {tp("archive")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function rootIds(nodes: PageNavNode[]): Set<string> {
  const ids = new Set(nodes.map((node) => node.id));
  // Whole tree: every parent present is loaded. Lazy tree: only the roots are; the rest has `hasChildren` and no rows.
  return new Set(nodes.filter((node) => node.parentId === null || !ids.has(node.parentId)).map((node) => node.id));
}
