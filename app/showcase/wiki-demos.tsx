"use client";

import type { Editor } from "@tiptap/react";
import { AlignLeft, Download, GitBranch, Image as ImageIcon, Maximize2, Pencil, Plus, Table as TableIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import { EditorNodes } from "@/components/wiki/editor-nodes";
import { EditorShell } from "@/components/wiki/editor-shell";
import { type CommentThreadData, InlineCommentMarker, InlineCommentPopover } from "@/components/wiki/inline-comment";
import { Outline } from "@/components/wiki/outline";
import { PageCard } from "@/components/wiki/page-card";
import { type DropPosition, PageTree, type PageTreeNode } from "@/components/wiki/page-tree";
import { ReadingColumn } from "@/components/wiki/reading-column";
import { SpaceCard } from "@/components/wiki/space-card";
import { Section } from "./section";
import { WikiDemosExtra } from "./wiki-demos-extra";

const INITIAL_TREE: PageTreeNode[] = [
  { id: "start", title: "Getting started", emoji: "📘" },
  {
    id: "product",
    title: "Product",
    emoji: "🧭",
    children: [
      { id: "roadmap", title: "Roadmap", emoji: "🗺️" },
      { id: "principles", title: "Design principles", emoji: "✨" },
    ],
  },
  {
    id: "engineering",
    title: "Engineering",
    emoji: "⚙️",
    children: [{ id: "architecture", title: "Architecture overview", emoji: "🏗️" }],
  },
];

const OUTLINE = [
  { id: "summary", title: "Summary", level: 1 },
  { id: "context", title: "Context", level: 1 },
  { id: "decision", title: "Decision", level: 2 },
  { id: "next", title: "Next steps", level: 1 },
];

const THREAD: CommentThreadData = {
  id: "c-1",
  author: "Ana Novak",
  body: "Should we include the mobile case here?",
  time: "12m ago",
  quote: "The page list is available to every member of the space.",
};

function findNode(nodes: PageTreeNode[], id: string): PageTreeNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const child = node.children ? findNode(node.children, id) : undefined;
    if (child) return child;
  }
  return undefined;
}

function removeNode(nodes: PageTreeNode[], id: string): PageTreeNode[] {
  return nodes
    .filter((node) => node.id !== id)
    .map((node) => (node.children ? { ...node, children: removeNode(node.children, id) } : node));
}

function insertNode(nodes: PageTreeNode[], node: PageTreeNode, targetId: string, position: DropPosition): PageTreeNode[] {
  if (position === "inside") {
    return nodes.map((current) =>
      current.id === targetId
        ? { ...current, children: [...(current.children ?? []), node] }
        : current.children
          ? { ...current, children: insertNode(current.children, node, targetId, position) }
          : current,
    );
  }
  const index = nodes.findIndex((current) => current.id === targetId);
  if (index >= 0) {
    const next = [...nodes];
    next.splice(position === "before" ? index : index + 1, 0, node);
    return next;
  }
  return nodes.map((current) =>
    current.children ? { ...current, children: insertNode(current.children, node, targetId, position) } : current,
  );
}

function TreeDemo() {
  const t = useTranslations("showcase.wiki");
  const [nodes, setNodes] = React.useState<PageTreeNode[]>(INITIAL_TREE);
  const [activeId, setActiveId] = React.useState("roadmap");

  const addPage = (parentId?: string) => {
    const id = `page-${Date.now()}`;
    const page: PageTreeNode = { id, title: t("untitledPage"), emoji: "📄" };
    setNodes((current) => (parentId ? insertNode(current, page, parentId, "inside") : [...current, page]));
    setActiveId(id);
    toast.success(parentId ? t("subpageAdded") : t("pageAdded"));
  };

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="w-full max-w-64 rounded-lg border border-border bg-card p-2">
        <PageTree
          nodes={nodes}
          activeId={activeId}
          onSelect={setActiveId}
          onAddPage={addPage}
          onMove={(dragId, targetId, position) => {
            const moved = findNode(nodes, dragId);
            if (!moved) return;
            setNodes((current) => insertNode(removeNode(current, dragId), moved, targetId, position));
            toast.success(t("pageMoved"), { action: { label: t("undo"), onClick: () => setNodes(INITIAL_TREE) } });
          }}
        />
      </div>
      <p className="max-w-64 text-sm text-muted-foreground">{t("treeHint")}</p>
    </div>
  );
}

const EDITOR_CONTENT =
  "<h2>Release checklist</h2><p>We ship the wiki <strong>after</strong> the access review.</p><ul><li>Confirm space members</li><li>Archive old drafts</li></ul>";

export default function WikiShowcase() {
  const t = useTranslations("showcase.wiki");
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const [outlineActive, setOutlineActive] = React.useState("summary");
  const [diagramOpen, setDiagramOpen] = React.useState(false);

  return (
    <>
      <Section title={t("sectionTree")} group="wiki">
        <TreeDemo />
      </Section>

      <Section title={t("sectionSpacesPages")} group="wiki">
        <div className="grid gap-3 sm:grid-cols-2">
          <SpaceCard
            name="Product"
            spaceKey="PROD"
            description="Roadmaps, research notes and product decisions for the whole team."
            pageCount={24}
            updatedAt="2h ago"
            members={[
              { id: "u1", name: "Rafi Sayed" },
              { id: "u2", name: "Ana Novak" },
            ]}
            onOpen={() => toast.success(t("openingSpace"))}
          />
          <PageCard
            title={t("pageArchitecture")}
            excerpt="How the web app, background jobs and search service fit together."
            author="Kenji Tanaka"
            authorId="u3"
            updatedAt="yesterday"
            commentCount={3}
            onOpen={() => toast.success(t("openingPage"))}
          />
          <PageCard
            title={t("pageQ4")}
            excerpt="Working draft — not shared with the team yet."
            author="Ana Novak"
            authorId="u2"
            updatedAt="just now"
            draft
            onOpen={() => toast.success(t("openingDraft"))}
          />
        </div>
      </Section>

      <Section title={t("sectionEditor")} group="wiki">
        <EditorShell content={EDITOR_CONTENT} onReady={setEditor} onChange={() => undefined} />
        <EditorNodes editor={editor} />
        <PageEditor
          content="<p>Draft the announcement, then link the release checklist for reviewers.</p>"
          onChange={() => undefined}
          onUploadImage={async () => null}
        >
          <textarea
            aria-label={t("pageTitleAria")}
            placeholder={t("pageTitlePlaceholder")}
            defaultValue="Release checklist"
            rows={1}
            className="w-full resize-none bg-transparent text-2xl font-semibold outline-none placeholder:text-muted-foreground/60"
          />
        </PageEditor>
        {/* Template variant: no attachment parent and no ticket picker, so those inserts are hidden. */}
        <PageEditor
          content="<p>The same editor for a wiki template: no attachment parent, so image, video, audio, diagram, sketch and ticket inserts are not offered.</p>"
          onChange={() => undefined}
        >
          <textarea
            aria-label={t("pageTitleAria")}
            defaultValue="Announcement template"
            rows={1}
            className="w-full resize-none bg-transparent text-2xl font-semibold outline-none placeholder:text-muted-foreground/60"
          />
        </PageEditor>
      </Section>

      <Section title={t("sectionPanels")} group="wiki">
        <div className="wiki-prose flex max-w-[760px] flex-col">
          <div data-panel="info" className="wiki-panel">
            <p>{t("panelInfo")}</p>
          </div>
          <div data-panel="note" className="wiki-panel">
            <p>{t("panelNote")}</p>
          </div>
          <div data-panel="success" className="wiki-panel">
            <p>{t("panelSuccess")}</p>
          </div>
          <div data-panel="warning" className="wiki-panel">
            <p>{t("panelWarning")}</p>
          </div>
          <div data-panel="error" className="wiki-panel">
            <p>{t("panelError")}</p>
          </div>
        </div>
      </Section>

      <Section title={t("sectionOutline")} group="wiki">
        <div className="flex flex-wrap gap-6">
          <Outline items={OUTLINE} activeId={outlineActive} onSelect={setOutlineActive} className="w-48" />
          <ReadingColumn className="rounded-lg border border-border bg-card">
            <h2 className="text-lg font-semibold">{t("readingTitle")}</h2>
            <p className="mt-2 text-sm text-muted-foreground">{t("readingBody")}</p>
          </ReadingColumn>
        </div>
      </Section>

      <Section title={t("sectionInlineComments")} group="wiki">
        <p className="text-sm">
          {t("pageListAvailable")} <InlineCommentMarker count={2} /> {t("markerHint")}
        </p>
        <div className="flex">
          <InlineCommentPopover thread={THREAD} onResolve={() => toast.success(t("threadUpdated"))} />
        </div>
      </Section>

      <Section title={t("diagramSectionTitle")} nav={t("diagramNav")} group="wiki">
        <div className="flex max-w-2xl flex-col gap-4">
          <DiagramBlock onEdit={() => setDiagramOpen(true)} />
          <div className="flex flex-col gap-2">
            <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t("diagramErrorStatesCaption")}
            </span>
            <DiagramErrorState kind="unconfigured" />
            <DiagramErrorState kind="invalid" url="embed.diagrams.net" />
          </div>
          <div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="secondary" size="sm">
                  <Plus className="size-4" /> {t("diagramInsert")}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuItem onSelect={() => toast.success(t("diagramInsertText"))}>
                  <AlignLeft className="size-4" /> {t("diagramInsertText")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => toast.success(t("diagramInsertImage"))}>
                  <ImageIcon className="size-4" /> {t("diagramInsertImage")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDiagramOpen(true)}>
                  <GitBranch className="size-4" /> {t("diagramInsertItem")}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => toast.success(t("diagramInsertTable"))}>
                  <TableIcon className="size-4" /> {t("diagramInsertTable")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <DiagramEditorFrame open={diagramOpen} onOpenChange={setDiagramOpen} />
      </Section>

      <WikiDemosExtra />
    </>
  );
}

const DIAGRAM_SAMPLE = "/showcase/sample-diagram.svg";
/** Mocked editor start-up delay, so the loading state is visible. */
const EDITOR_LOAD_MS = 900;

/** Diagram block as it renders in wiki, description and comment contexts: a stored diagram image with an edit action. */
function DiagramBlock({ onEdit }: { onEdit: () => void }) {
  const t = useTranslations("showcase.wiki");
  return (
    <figure className="overflow-hidden rounded-lg border border-border bg-card">
      {/* biome-ignore lint/performance/noImgElement: bundled sample asset, no optimization needed */}
      <img src={DIAGRAM_SAMPLE} alt={t("diagramBlockAlt")} className="h-44 w-full object-contain bg-muted/30" />
      <figcaption className="flex items-center gap-2 px-3 py-2">
        <span className="flex size-6 items-center justify-center rounded-md bg-primary-subtle text-primary-strong">
          <GitBranch className="size-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{t("diagramBlockCaption")}</span>
        <Button type="button" variant="secondary" size="sm" onClick={onEdit}>
          <Pencil className="size-4" /> {t("diagramEdit")}
        </Button>
      </figcaption>
    </figure>
  );
}

/** Inline error for an unconfigured service or a configured address that is not a valid URL; the stored diagram is never touched. */
function DiagramErrorState({ kind, url }: { kind: "unconfigured" | "invalid"; url?: string }) {
  const t = useTranslations("showcase.wiki");
  return (
    <Alert variant="destructive" data-diagram-error={kind}>
      <AlertTitle>{t(kind === "invalid" ? "diagramInvalidTitle" : "diagramUnconfiguredTitle")}</AlertTitle>
      <AlertDescription>{kind === "invalid" ? t("diagramInvalidBody", { url: url ?? "" }) : t("diagramUnconfiguredBody")}</AlertDescription>
    </Alert>
  );
}

/** Mocked embed-mode editor frame (no real iframe): shows a loading state, then the editor canvas. */
function DiagramEditorFrame({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations("showcase.wiki");
  const [loading, setLoading] = React.useState(true);
  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    const timer = window.setTimeout(() => setLoading(false), EDITOR_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, [open]);
  const tools = [
    { Icon: Plus, label: t("diagramToolAdd") },
    { Icon: Maximize2, label: t("diagramToolFit") },
    { Icon: Download, label: t("diagramToolExport") },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[calc(100dvh-2rem)] max-w-[calc(100%-2rem)] flex-col gap-3 p-0 sm:max-w-5xl"
        data-slot="diagram-editor-frame"
      >
        <DialogHeader className="border-b border-border px-4 pt-4 pr-12">
          <DialogTitle>{t("diagramBlockCaption")}</DialogTitle>
          <DialogDescription>{t("diagramMockNote")}</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-1 px-4" aria-hidden="true">
          {tools.map(({ Icon, label }) => (
            <span
              key={label}
              className="flex size-7 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground"
            >
              <Icon className="size-3.5" />
            </span>
          ))}
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center border-y border-dashed border-border bg-muted/40 px-4">
          {loading ? (
            <div role="status" aria-busy="true" className="flex w-full max-w-md flex-col items-center gap-3">
              <Skeleton className="h-32 w-full" />
              <span className="text-sm text-muted-foreground">{t("diagramLoading")}</span>
            </div>
          ) : (
            // biome-ignore lint/performance/noImgElement: bundled sample asset, no optimization needed
            <img
              src={DIAGRAM_SAMPLE}
              alt={t("diagramBlockAlt")}
              className="max-h-full max-w-full rounded-md border border-border object-contain"
            />
          )}
        </div>
        <DialogFooter className="px-4 pb-4">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            {t("diagramCancel")}
          </Button>
          <Button
            type="button"
            disabled={loading}
            onClick={() => {
              toast.success(t("diagramSaved"));
              onOpenChange(false);
            }}
          >
            {t("diagramSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
