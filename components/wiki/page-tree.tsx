"use client";

import { ChevronRight, FileText, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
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
};

type PageTreeProps = {
  nodes: PageTreeNode[];
  activeId?: string;
  onSelect?: (id: string) => void;
  onAddPage?: (parentId?: string) => void;
  onMove?: (dragId: string, targetId: string, position: DropPosition) => void;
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

type BranchProps = {
  node: PageTreeNode;
  depth: number;
  activeId?: string;
  expanded: ReadonlySet<string>;
  draggingId: string | null;
  dropTarget: { id: string; position: DropPosition } | null;
  onToggle: (id: string) => void;
  onSelect?: (id: string) => void;
  onAddPage?: (parentId?: string) => void;
  onMove?: (dragId: string, targetId: string, position: DropPosition) => void;
  onDragStart: (id: string) => void;
  onDragOver: (id: string, position: DropPosition) => void;
  onDragLeave: (id: string) => void;
  onDragEnd: () => void;
  onDrop: (targetId: string, position: DropPosition) => void;
  busy?: boolean;
};

function Branch(props: BranchProps) {
  const t = useTranslations("wiki");
  const { node, depth, activeId, expanded, draggingId, dropTarget } = props;
  const hasChildren = Boolean(node.children?.length);
  const isOpen = expanded.has(node.id);
  const isDropTarget = dropTarget?.id === node.id;
  const isActive = activeId === node.id;

  return (
    <li data-slot="page-tree-item">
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
          <button
            type="button"
            aria-label={isOpen ? t("collapseNamed", { label: node.title }) : t("expandNamed", { label: node.title })}
            aria-expanded={isOpen}
            onClick={() => props.onToggle(node.id)}
            className="flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <ChevronRight className={cn("size-4 transition-transform", isOpen && "rotate-90")} />
          </button>
        ) : (
          <span className="size-6 shrink-0" aria-hidden="true" />
        )}
        <button
          type="button"
          draggable={!props.busy}
          onDragStart={(event) => {
            event.dataTransfer.setData("text/plain", node.id);
            event.dataTransfer.effectAllowed = "move";
            props.onDragStart(node.id);
          }}
          onDragEnd={props.onDragEnd}
          onDragOver={(event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            props.onDragOver(node.id, dropPosition(event));
          }}
          onDragLeave={() => props.onDragLeave(node.id)}
          onDrop={(event) => {
            event.preventDefault();
            props.onDrop(node.id, dropPosition(event));
          }}
          onClick={() => props.onSelect?.(node.id)}
          aria-current={isActive ? "page" : undefined}
          className={cn(
            "flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
            isActive && "font-semibold text-primary-strong",
          )}
        >
          <span aria-hidden="true" className="w-4 shrink-0 text-center text-xs">
            {node.emoji ?? <FileText className="inline size-4 text-muted-foreground" />}
          </span>
          <span className="truncate" title={node.title}>
            {node.title}
          </span>
          {node.verificationState === "review-due" || node.verificationState === "stale" ? (
            <VerificationBadge state={node.verificationState} className="shrink-0" />
          ) : null}
        </button>
        <button
          type="button"
          disabled={props.busy}
          aria-label={t("addPageUnder", { title: node.title })}
          onClick={() => props.onAddPage?.(node.id)}
          className="flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100"
        >
          <Plus className="size-4" />
        </button>
      </div>
      {hasChildren && isOpen ? (
        <ul data-slot="page-tree-group" className="flex flex-col gap-0.5">
          {node.children?.map((child) => (
            <Branch key={child.id} {...props} node={child} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function PageTree({ nodes, activeId, onSelect, onAddPage, onMove, busy, className }: PageTreeProps) {
  const t = useTranslations("wiki");
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(() => new Set(nodes.map((node) => node.id)));
  const [draggingId, setDraggingId] = React.useState<string | null>(null);
  const [dropTarget, setDropTarget] = React.useState<{ id: string; position: DropPosition } | null>(null);

  const toggle = (id: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDrop = (targetId: string, position: DropPosition) => {
    const dragId = draggingId;
    if (dragId && dragId !== targetId) onMove?.(dragId, targetId, position);
    setDraggingId(null);
    setDropTarget(null);
  };

  return (
    <nav
      data-slot="page-tree"
      aria-label={t("pageTreeAria")}
      aria-busy={busy || undefined}
      className={cn("flex flex-col gap-1", busy && "opacity-60", className)}
    >
      <ul className="flex flex-col gap-0.5">
        {nodes.map((node) => (
          <Branch
            key={node.id}
            node={node}
            depth={0}
            activeId={activeId}
            expanded={expanded}
            draggingId={draggingId}
            dropTarget={dropTarget}
            onToggle={toggle}
            onSelect={onSelect}
            onAddPage={onAddPage}
            onMove={onMove}
            onDragStart={setDraggingId}
            onDragOver={(id, position) => setDropTarget({ id, position })}
            onDragLeave={(id) => setDropTarget((current) => (current?.id === id ? null : current))}
            onDragEnd={() => {
              setDraggingId(null);
              setDropTarget(null);
            }}
            onDrop={handleDrop}
            busy={busy}
          />
        ))}
      </ul>
      <Button
        variant="ghost"
        size="sm"
        className="justify-start"
        disabled={busy}
        aria-busy={busy || undefined}
        onClick={() => onAddPage?.()}
      >
        <Plus className="size-4" /> {t("newPage")}
      </Button>
    </nav>
  );
}
