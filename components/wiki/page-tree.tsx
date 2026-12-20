"use client";

import { Archive, ChevronRight, FileText, Link2, Lock, MoreHorizontal, Pencil, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { VerificationBadge } from "@/components/wiki/verification-badge";
import { cn } from "@/lib/utils";
import type { VerificationState } from "@/lib/wiki/verification-state";

export type DropPosition = "before" | "after" | "inside";

export type PageTreeNode = {
  id: string;
  title: string;
  emoji?: string;
  children?: PageTreeNode[];
  /** Verification freshness (C1); only actionable states render a badge in the tree. */
  verificationState?: VerificationState;
  /** Page has its own access list; drawn with a lock so the restriction is visible. */
  restricted?: boolean;
  /** Children exist but have not been loaded yet (large spaces); expanding asks `onLoadChildren`. */
  lazy?: boolean;
};

type PageTreeProps = {
  nodes: PageTreeNode[];
  activeId?: string;
  /** Real page URL for a node: the tree item is a link (prefetch, new tab, in-app navigation). */
  hrefFor?: (id: string) => string;
  /** Fallback click handler when no href is available. */
  onSelect?: (id: string) => void;
  /** Shows "New child page" in the row menu (this is the only add affordance per row). */
  onAddPage?: (parentId?: string) => void;
  onRename?: (node: PageTreeNode) => void;
  onCopyLink?: (node: PageTreeNode) => void;
  onArchive?: (node: PageTreeNode) => void;
  onMove?: (dragId: string, targetId: string, position: DropPosition) => void;
  /** Loads the children of a `lazy` node; the tree shows a spinner until the promise settles. */
  onLoadChildren?: (id: string) => Promise<void>;
  /** Remembers the expanded set across visits (localStorage, one entry per key). Omit for no memory. */
  storageKey?: string;
  /** True while an add/move request is in flight: drag and add controls disable. */
  busy?: boolean;
  className?: string;
};

function dropPosition(event: React.DragEvent<HTMLElement>): DropPosition {
  const rect = event.currentTarget.getBoundingClientRect();
  const ratio = (event.clientY - rect.top) / rect.height;
  if (ratio < 0.25) return "before";
  if (ratio > 0.75) return "after";
  return "inside";
}

const STORAGE_PREFIX = "wiki.tree.expanded:";

function readExpanded(storageKey: string | undefined, fallback: () => Set<string>): Set<string> {
  if (!storageKey || typeof window === "undefined") return fallback();
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + storageKey);
    if (raw === null) return fallback();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === "string")) : fallback();
  } catch {
    return fallback();
  }
}

function writeExpanded(storageKey: string | undefined, expanded: ReadonlySet<string>) {
  if (!storageKey || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + storageKey, JSON.stringify([...expanded]));
  } catch {
    // Private mode or a full quota: the tree still works, it just forgets.
  }
}

/** Ids from the root down to (not including) `targetId`; empty when the node is not in the tree. */
export function ancestorIds(nodes: PageTreeNode[], targetId: string): string[] {
  const walk = (list: PageTreeNode[], trail: string[]): string[] | null => {
    for (const node of list) {
      if (node.id === targetId) return trail;
      const found = node.children ? walk(node.children, [...trail, node.id]) : null;
      if (found) return found;
    }
    return null;
  };
  return walk(nodes, []) ?? [];
}

/** The tree with only nodes whose title matches, keeping the ancestors of every match. */
export function filterTree(nodes: PageTreeNode[], term: string): PageTreeNode[] {
  const needle = term.trim().toLowerCase();
  if (!needle) return nodes;
  const keep = (node: PageTreeNode): PageTreeNode | null => {
    const children = (node.children ?? []).map(keep).filter((child): child is PageTreeNode => child !== null);
    if (children.length > 0 || node.title.toLowerCase().includes(needle)) return { ...node, children };
    return null;
  };
  return nodes.map(keep).filter((node): node is PageTreeNode => node !== null);
}

function allIds(nodes: PageTreeNode[]): string[] {
  return nodes.flatMap((node) => [node.id, ...allIds(node.children ?? [])]);
}

/** The rendered row for a node id (avoids `CSS.escape`, which jsdom 26 lacks). */
function itemElement(root: HTMLElement | null, id: string): HTMLElement | undefined {
  return Array.from(root?.querySelectorAll<HTMLElement>("[data-tree-id]") ?? []).find((element) => element.dataset.treeId === id);
}

type FlatItem = { node: PageTreeNode; parentId: string | null; depth: number };

/** The nodes a keyboard user can reach right now, in reading order (collapsed subtrees skipped). */
export function visibleItems(nodes: PageTreeNode[], expanded: ReadonlySet<string>): FlatItem[] {
  const out: FlatItem[] = [];
  const walk = (list: PageTreeNode[], parentId: string | null, depth: number) => {
    for (const node of list) {
      out.push({ node, parentId, depth });
      if (node.children?.length && expanded.has(node.id)) walk(node.children, node.id, depth + 1);
    }
  };
  walk(nodes, null, 0);
  return out;
}

type BranchProps = {
  node: PageTreeNode;
  depth: number;
  position: number;
  setSize: number;
  activeId?: string;
  focusId: string | null;
  expanded: ReadonlySet<string>;
  loading: ReadonlySet<string>;
  draggingId: string | null;
  dropTarget: { id: string; position: DropPosition } | null;
  hrefFor?: (id: string) => string;
  onSelect?: (id: string) => void;
  onAddPage?: (parentId?: string) => void;
  onRename?: (node: PageTreeNode) => void;
  onCopyLink?: (node: PageTreeNode) => void;
  onArchive?: (node: PageTreeNode) => void;
  onMove?: (dragId: string, targetId: string, position: DropPosition) => void;
  onToggle: (node: PageTreeNode) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLElement>, node: PageTreeNode) => void;
  onFocusItem: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragOver: (id: string, position: DropPosition) => void;
  onDragLeave: (id: string) => void;
  onDragEnd: () => void;
  onDrop: (targetId: string, position: DropPosition) => void;
  suppressClick: React.RefObject<boolean>;
  busy?: boolean;
};

function Branch(props: BranchProps) {
  const t = useTranslations("wiki");
  const { node, depth, activeId, expanded, draggingId, dropTarget } = props;
  const hasChildren = Boolean(node.children?.length) || Boolean(node.lazy);
  const isOpen = expanded.has(node.id);
  const isLoading = props.loading.has(node.id);
  const isDropTarget = dropTarget?.id === node.id;
  const isActive = activeId === node.id;
  const showChildren = Boolean(node.children?.length) && isOpen;
  const hasMenu = Boolean(props.onAddPage || props.onRename || props.onCopyLink || props.onArchive);

  const itemProps = {
    "data-tree-id": node.id,
    tabIndex: props.focusId === node.id ? 0 : -1,
    "aria-level": depth + 1,
    "aria-posinset": props.position,
    "aria-setsize": props.setSize,
    "aria-expanded": hasChildren ? isOpen : undefined,
    "aria-selected": isActive,
    "aria-current": isActive ? ("page" as const) : undefined,
    "aria-keyshortcuts": props.onAddPage ? "+" : undefined,
    draggable: !props.busy,
    onDragStart: (event: React.DragEvent<HTMLElement>) => {
      event.dataTransfer.setData("text/plain", node.id);
      event.dataTransfer.effectAllowed = "move";
      props.onDragStart(node.id);
    },
    onDragEnd: () => {
      props.suppressClick.current = true;
      props.onDragEnd();
    },
    onDragOver: (event: React.DragEvent<HTMLElement>) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      props.onDragOver(node.id, dropPosition(event));
    },
    onDragLeave: () => props.onDragLeave(node.id),
    onDrop: (event: React.DragEvent<HTMLElement>) => {
      event.preventDefault();
      props.onDrop(node.id, dropPosition(event));
    },
    onFocus: () => props.onFocusItem(node.id),
    onKeyDown: (event: React.KeyboardEvent<HTMLElement>) => props.onKeyDown(event, node),
  };

  const face = (
    <>
      <span aria-hidden="true" className="w-4 shrink-0 text-center text-xs">
        {node.emoji ?? <FileText className="inline size-4 text-muted-foreground" />}
      </span>
      <span className="truncate" title={node.title}>
        {node.title}
      </span>
      {node.restricted ? <Lock className="size-3 shrink-0 text-muted-foreground" aria-label={t("restrictedPage")} /> : null}
      {node.verificationState === "review-due" || node.verificationState === "stale" ? (
        <VerificationBadge state={node.verificationState} className="shrink-0" />
      ) : null}
    </>
  );

  const itemClassName = cn(
    "flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
    isActive && "bg-primary-subtle font-semibold text-primary-strong",
  );

  return (
    <li role="none" data-slot="page-tree-item">
      <div
        className={cn(
          "group flex h-7 items-center gap-0.5 rounded-md pr-1 transition-colors",
          isActive && "bg-primary-subtle",
          isDropTarget && dropTarget?.position === "inside" && "bg-primary-subtle ring-1 ring-primary",
          isDropTarget && dropTarget?.position === "before" && "ring-1 ring-primary ring-inset",
          isDropTarget && dropTarget?.position === "after" && "border-b-2 border-primary",
          draggingId === node.id && "opacity-50",
        )}
        style={{ paddingLeft: depth * 14 }}
      >
        {hasChildren ? (
          // Out of the tab order: Left/Right arrows on the item do the same, so the tree is one tab stop.
          <button
            type="button"
            tabIndex={-1}
            aria-label={isOpen ? t("collapseNamed", { label: node.title }) : t("expandNamed", { label: node.title })}
            aria-expanded={isOpen}
            onClick={() => props.onToggle(node)}
            className="flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            {isLoading ? (
              <Spinner className="size-3.5" />
            ) : (
              <ChevronRight className={cn("size-4 transition-transform", isOpen && "rotate-90")} />
            )}
          </button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden="true" />
        )}
        {props.hrefFor ? (
          <Link
            href={props.hrefFor(node.id)}
            role="treeitem"
            {...itemProps}
            onClick={(event) => {
              // A drag ends with a click on the row; that click must not navigate.
              if (props.suppressClick.current) {
                props.suppressClick.current = false;
                event.preventDefault();
              }
            }}
            className={itemClassName}
          >
            {face}
          </Link>
        ) : (
          <button type="button" role="treeitem" {...itemProps} onClick={() => props.onSelect?.(node.id)} className={itemClassName}>
            {face}
          </button>
        )}
        {hasMenu ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                tabIndex={-1}
                aria-label={t("pageActionsNamed", { label: node.title })}
                className="flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100"
              >
                <MoreHorizontal className="size-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {props.onAddPage ? (
                <DropdownMenuItem onSelect={() => props.onAddPage?.(node.id)}>
                  <Plus className="size-4" /> {t("addChildPage")}
                </DropdownMenuItem>
              ) : null}
              {props.onRename ? (
                <DropdownMenuItem onSelect={() => props.onRename?.(node)}>
                  <Pencil className="size-4" /> {t("renamePage")}
                </DropdownMenuItem>
              ) : null}
              {props.onCopyLink ? (
                <DropdownMenuItem onSelect={() => props.onCopyLink?.(node)}>
                  <Link2 className="size-4" /> {t("copyPageLink")}
                </DropdownMenuItem>
              ) : null}
              {props.onArchive ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onSelect={() => props.onArchive?.(node)}>
                    <Archive className="size-4" /> {t("archivePage")}
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      {showChildren ? (
        // biome-ignore lint/a11y/useSemanticElements: ARIA tree pattern requires role=group on the nested list
        <ul role="group" data-slot="page-tree-group" className="flex flex-col gap-0.5">
          {node.children?.map((child, index) => (
            <Branch key={child.id} {...props} node={child} depth={depth + 1} position={index + 1} setSize={node.children?.length ?? 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function PageTree({
  nodes,
  activeId,
  hrefFor,
  onSelect,
  onAddPage,
  onRename,
  onCopyLink,
  onArchive,
  onMove,
  onLoadChildren,
  storageKey,
  busy,
  className,
}: PageTreeProps) {
  const t = useTranslations("wiki");
  const rootRef = React.useRef<HTMLUListElement>(null);
  const suppressClick = React.useRef(false);
  const [filter, setFilter] = React.useState("");
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(() =>
    readExpanded(storageKey, () => new Set(nodes.map((node) => node.id))),
  );
  const [loading, setLoading] = React.useState<ReadonlySet<string>>(() => new Set());
  const [focusId, setFocusId] = React.useState<string | null>(activeId ?? nodes[0]?.id ?? null);
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [dropTarget, setDropTarget] = React.useState<{ id: string; position: DropPosition } | null>(null);

  const filtered = React.useMemo(() => filterTree(nodes, filter), [nodes, filter]);
  // While filtering, every match and its ancestors are open.
  const effectiveExpanded = React.useMemo(() => (filter.trim() ? new Set(allIds(filtered)) : expanded), [filter, filtered, expanded]);

  // The current page is always visible: its ancestors open themselves, and are remembered like any other.
  const activeTrail = React.useMemo(() => (activeId ? ancestorIds(nodes, activeId) : []), [nodes, activeId]);
  const trailKey = activeTrail.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `trailKey` stands for `activeTrail`, so the effect runs on content, not identity.
  React.useEffect(() => {
    if (activeTrail.length === 0) return;
    setExpanded((previous) => {
      if (activeTrail.every((id) => previous.has(id))) return previous;
      const next = new Set([...previous, ...activeTrail]);
      writeExpanded(storageKey, next);
      return next;
    });
  }, [trailKey, storageKey]);

  // Keep the page being read on screen in a long tree (the tree scrolls on its own).
  React.useEffect(() => {
    if (!activeId) return;
    itemElement(rootRef.current, activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  // Keep the one tab stop on something that exists: the page being read, else the first node.
  React.useEffect(() => {
    setFocusId((current) => {
      const visible = visibleItems(nodes, effectiveExpanded);
      if (current && visible.some((item) => item.node.id === current)) return current;
      return (activeId && visible.some((item) => item.node.id === activeId) ? activeId : visible[0]?.node.id) ?? null;
    });
  }, [nodes, effectiveExpanded, activeId]);

  const attempted = React.useRef(new Set<string>());

  const setOpen = React.useCallback(
    (node: PageTreeNode, open: boolean) => {
      setExpanded((previous) => {
        if (previous.has(node.id) === open) return previous;
        const next = new Set(previous);
        if (open) next.add(node.id);
        else next.delete(node.id);
        writeExpanded(storageKey, next);
        return next;
      });
      if (open && node.lazy && onLoadChildren) {
        attempted.current.add(node.id);
        setLoading((previous) => new Set(previous).add(node.id));
        void onLoadChildren(node.id).finally(() =>
          setLoading((previous) => {
            const next = new Set(previous);
            next.delete(node.id);
            return next;
          }),
        );
      }
    },
    [onLoadChildren, storageKey],
  );

  // Branches that were open before a refresh (or remembered from the last visit) reload their children once.
  React.useEffect(() => {
    if (!onLoadChildren) return;
    for (const { node } of visibleItems(nodes, expanded)) {
      if (!node.lazy) {
        // Loaded: forget it, so a later refresh that drops its children can load them again.
        attempted.current.delete(node.id);
        continue;
      }
      if (attempted.current.has(node.id)) continue;
      attempted.current.add(node.id);
      setLoading((previous) => new Set(previous).add(node.id));
      void onLoadChildren(node.id).finally(() =>
        setLoading((previous) => {
          const next = new Set(previous);
          next.delete(node.id);
          return next;
        }),
      );
    }
  }, [nodes, expanded, onLoadChildren]);

  const toggle = (node: PageTreeNode) => setOpen(node, !effectiveExpanded.has(node.id));

  const focusItem = (id: string | undefined) => {
    if (!id) return;
    setFocusId(id);
    itemElement(rootRef.current, id)?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLElement>, node: PageTreeNode) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const items = visibleItems(filtered, effectiveExpanded);
    const index = items.findIndex((item) => item.node.id === node.id);
    const hasChildren = Boolean(node.children?.length) || Boolean(node.lazy);
    const isOpen = effectiveExpanded.has(node.id);
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusItem(items[index + 1]?.node.id);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusItem(items[index - 1]?.node.id);
        break;
      case "Home":
        event.preventDefault();
        focusItem(items[0]?.node.id);
        break;
      case "End":
        event.preventDefault();
        focusItem(items.at(-1)?.node.id);
        break;
      case "ArrowRight":
        event.preventDefault();
        if (hasChildren && !isOpen) setOpen(node, true);
        else if (hasChildren) focusItem(node.children?.[0]?.id);
        break;
      case "ArrowLeft":
        event.preventDefault();
        if (hasChildren && isOpen) setOpen(node, false);
        else focusItem(items[index]?.parentId ?? undefined);
        break;
      case "+":
        if (onAddPage && !busy) {
          event.preventDefault();
          onAddPage(node.id);
        }
        break;
      default:
    }
  };

  const handleDrop = (targetId: string, position: DropPosition) => {
    const dragId = draggingId;
    if (dragId && dragId !== targetId) onMove?.(dragId, targetId, position);
    setDraggingId(null);
    setDropTarget(null);
    suppressClick.current = true;
  };

  return (
    <nav
      data-slot="page-tree"
      aria-label={t("pageTreeAria")}
      aria-busy={busy || undefined}
      className={cn("flex flex-col gap-1", busy && "opacity-60", className)}
    >
      {nodes.length > 5 ? (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label={t("filterPages")}
            placeholder={t("filterPages")}
            className="h-7 bg-card pr-2 pl-7 text-xs"
          />
        </div>
      ) : null}
      {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: ARIA tree pattern */}
      <ul ref={rootRef} role="tree" aria-label={t("pageTreeAria")} className="flex flex-col gap-0.5">
        {filtered.map((node, index) => (
          <Branch
            key={node.id}
            node={node}
            depth={0}
            position={index + 1}
            setSize={filtered.length}
            activeId={activeId}
            focusId={focusId}
            expanded={effectiveExpanded}
            loading={loading}
            draggingId={draggingId}
            dropTarget={dropTarget}
            hrefFor={hrefFor}
            onSelect={onSelect}
            onAddPage={onAddPage}
            onRename={onRename}
            onCopyLink={onCopyLink}
            onArchive={onArchive}
            onMove={onMove}
            onToggle={toggle}
            onKeyDown={handleKeyDown}
            onFocusItem={setFocusId}
            onDragStart={setDraggingId}
            onDragOver={(id, position) => setDropTarget({ id, position })}
            onDragLeave={(id) => setDropTarget((current) => (current?.id === id ? null : current))}
            onDragEnd={() => {
              setDraggingId(null);
              setDropTarget(null);
            }}
            onDrop={handleDrop}
            suppressClick={suppressClick}
            busy={busy}
          />
        ))}
      </ul>
      {onAddPage ? (
        <Button
          variant="ghost"
          size="sm"
          className="justify-start"
          disabled={busy}
          aria-busy={busy || undefined}
          onClick={() => onAddPage()}
        >
          <Plus className="size-4" /> {t("newPage")}
        </Button>
      ) : null}
    </nav>
  );
}
