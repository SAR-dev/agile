"use client";

import type { Editor } from "@tiptap/react";
import { GitCompare, Trash2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConflictBanner } from "@/components/wiki/conflict-banner";
import { DraftSavedIndicator, type DraftSaveState } from "@/components/wiki/draft-saved-indicator";
import { EditorNodes } from "@/components/wiki/editor-nodes";
import { EditorShell } from "@/components/wiki/editor-shell";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";
import type { TreePage } from "../../space-tree-client";
import { SpaceTreeClient } from "../../space-tree-client";

const TEMPLATES: WikiTemplate[] = [
  { id: "blank", title: "Blank page", description: "Start from an empty canvas.", icon: "page" },
  { id: "meeting", title: "Meeting notes", description: "Attendees, agenda and action items.", icon: "meeting" },
  { id: "retro", title: "Sprint retro", description: "What went well, what did not, next steps.", icon: "meeting" },
  { id: "spec", title: "Spec", description: "Problem, proposed design and open questions.", icon: "page" },
  { id: "decision", title: "Decision record", description: "Context, options and the final call.", icon: "decision" },
];

const TEMPLATE_CONTENT: Record<string, string> = {
  blank: "",
  meeting:
    "<h2>Attendees</h2><p>Add the people in the room.</p><h2>Agenda</h2><p>What will we cover?</p><h2>Action items</h2><ul><li>Action and owner</li></ul>",
  retro: "<h2>What went well</h2><p>Keep doing these things.</p><h2>What to improve</h2><p>Choose one change for next sprint.</p>",
  spec: "<h2>Problem</h2><p>What are we solving?</p><h2>Proposed design</h2><p>Describe the approach.</p><h2>Open questions</h2><p>List what is unresolved.</p>",
  decision:
    "<h2>Context</h2><p>Why is a decision needed?</p><h2>Options</h2><p>List the alternatives.</p><h2>Decision</h2><p>Record the final call.</p>",
};

type PageEditorClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  pageId: string;
  isNew: boolean;
  title: string;
  content: string;
  version: number;
  pages: TreePage[];
};

export function PageEditorClient(props: PageEditorClientProps) {
  const { workspaceSlug, workspaceId, spaceKey, spaceName, pageId, isNew, version, pages } = props;
  const [title, setTitle] = React.useState(props.title);
  const [saveState, setSaveState] = React.useState<DraftSaveState>("saved");
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const [conflict, setConflict] = React.useState(false);
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [versionMessage, setVersionMessage] = React.useState("");
  const [templateId, setTemplateId] = React.useState("blank");
  const timer = React.useRef<number | undefined>(undefined);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  const markChanged = React.useCallback(() => {
    window.clearTimeout(timer.current);
    setSaveState("saving");
    timer.current = window.setTimeout(() => setSaveState("saved"), 600);
  }, []);

  const publish = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const message = versionMessage.trim();
    setPublishOpen(false);
    setVersionMessage("");
    toast.success(message ? `Published v${version + 1} — ${message}` : `Published v${version + 1}`);
  };

  return (
    <div className="flex gap-6 p-5">
      <aside className="hidden w-48 shrink-0 lg:block">
        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Pages</p>
        <SpaceTreeClient
          workspaceSlug={workspaceSlug}
          workspaceId={workspaceId}
          spaceKey={spaceKey}
          pages={pages}
          canEdit
          className="mt-2"
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={base}>{spaceName}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href={`${base}/${pageId}`}>{isNew ? "New page" : props.title}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>Edit</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <PageHeader
          title={isNew ? "New page" : "Edit page"}
          meta={
            <span className="flex items-center gap-2">
              <DraftSavedIndicator state={saveState} savedAt="just now" />
              <span>· v{version}</span>
            </span>
          }
          actions={
            <>
              <Button variant="ghost" size="sm" onClick={() => setConflict(true)}>
                <GitCompare className="size-4" /> Simulate conflict
              </Button>
              <Button variant="secondary" onClick={() => setDiscardOpen(true)}>
                <Trash2 className="size-4" /> Discard draft
              </Button>
              <Button onClick={() => setPublishOpen(true)}>Publish</Button>
            </>
          }
        />

        {conflict ? (
          <ConflictBanner
            onViewTheirVersion={() => {
              setConflict(false);
              toast.info("Viewing the published version");
            }}
            onOverwrite={() => {
              setConflict(false);
              toast.success("Your draft overwrote the published version");
            }}
            onCopyMyChanges={() => toast.success("Your changes copied to a new draft")}
          />
        ) : null}

        {isNew ? (
          <div className="flex flex-col gap-2">
            <p className="text-xs font-medium text-muted-foreground">Choose a starting point</p>
            <TemplatePicker
              templates={TEMPLATES}
              selectedId={templateId}
              onSelect={(id) => {
                setTemplateId(id);
                editor?.commands.setContent(TEMPLATE_CONTENT[id] ?? "");
                markChanged();
                toast.success(`Template selected: ${id}`);
              }}
            />
          </div>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="page-title">Page title</Label>
          <Input
            id="page-title"
            aria-label="Page title"
            placeholder="Untitled page"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              markChanged();
            }}
          />
        </div>

        <EditorShell content={props.content} onChange={markChanged} onReady={setEditor} />
        <EditorNodes editor={editor} />

        <Alert variant="info">
          <AlertDescription>
            Type <kbd className="font-mono text-xs">/</kbd> for blocks and AI actions, select text for quick formatting, or paste and drag
            images into the editor.
          </AlertDescription>
        </Alert>
      </div>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent>
          <form onSubmit={publish} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Publish version {version + 1}</DialogTitle>
              <DialogDescription>Add a short note so readers can follow what changed.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="version-message">Version message (optional)</Label>
              <Textarea
                id="version-message"
                placeholder="Clarify session lifetime"
                value={versionMessage}
                onChange={(event) => setVersionMessage(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setPublishOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Publish</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this draft?</AlertDialogTitle>
            <AlertDialogDescription>Your unpublished edits will be removed. The published page stays unchanged.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => toast.success("Draft discarded")}
            >
              Discard draft
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
