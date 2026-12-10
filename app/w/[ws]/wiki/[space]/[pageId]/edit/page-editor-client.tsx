"use client";

import { Image } from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { TaskItem } from "@tiptap/extension-task-item";
import { TaskList } from "@tiptap/extension-task-list";
import { type Editor, generateHTML, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { assistPageSummaryAction } from "@/app/actions/ai";
import { discardDraftAction, publishAction, saveDraftAction } from "@/app/actions/wiki";
import { AiAssistDialog } from "@/components/ai/ai-assist-dialog";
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
import { uploadFile } from "@/lib/attachments/upload-client";
import { draftParagraphs } from "@/lib/editor/draft";
import type { TreePage } from "../../space-tree-client";
import { SpaceTreeClient } from "../../space-tree-client";

/** Same extension set as the editor, so JSON converts to the markup it renders. */
const CONTENT_EXTENSIONS = [StarterKit, TaskList, TaskItem.configure({ nested: true }), TableKit, Image];

type PageEditorClientProps = {
  workspaceSlug: string;
  workspaceId: string;
  spaceKey: string;
  spaceName: string;
  pageId: string;
  title: string;
  /** Content the editor starts with (draft, template, or published). */
  initialContentJson: Record<string, unknown> | null;
  /** The published content, used to reset the editor after a discard. */
  publishedContentJson: Record<string, unknown> | null;
  baseVersionId: string | null;
  version: number;
  editor: string;
  updated: string;
  hasDraft: boolean;
  pages: TreePage[];
  aiEnabled: boolean;
};

export function PageEditorClient(props: PageEditorClientProps) {
  const { workspaceSlug, workspaceId, spaceKey, spaceName, pageId } = props;
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const tai = useTranslations("ai");
  const te = useTranslations("editor");
  const terr = useTranslations("errors");
  const tc = useTranslations("common");
  const [aiDialog, setAiDialog] = React.useState<{ open: boolean; currentText: string }>({ open: false, currentText: "" });
  const [title, setTitle] = React.useState(props.title);
  const [saveState, setSaveState] = React.useState<DraftSaveState>("saved");
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const [conflict, setConflict] = React.useState(false);
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);
  const [versionMessage, setVersionMessage] = React.useState("");
  const editorRef = React.useRef<Editor | null>(null);
  const timer = React.useRef<number | undefined>(undefined);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;

  // Seeded once at mount; the editor owns the content afterwards.
  // generateHTML needs the browser DOM (ProseMirror's DOMSerializer); the editor
  // renders client-side, so the server can skip it.
  const [initialHtml] = React.useState(() =>
    typeof window === "undefined" || !props.initialContentJson
      ? ""
      : generateHTML(props.initialContentJson as JSONContent, CONTENT_EXTENSIONS),
  );
  const publishedHtml = React.useMemo(
    () =>
      typeof window === "undefined" || !props.publishedContentJson
        ? ""
        : generateHTML(props.publishedContentJson as JSONContent, CONTENT_EXTENSIONS),
    [props.publishedContentJson],
  );

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  const insertAiDraft = (text: string) => {
    const current = editorRef.current;
    if (!current) return;
    current.chain().focus().insertContent(draftParagraphs(text)).run();
  };

  const replaceAiDraft = (text: string) => {
    const current = editorRef.current;
    if (!current) return;
    current.commands.setContent({ type: "doc", content: draftParagraphs(text) });
  };

  // markChanged captures saveNow when the user types; a state-closed title
  // would save the previous value. Read the current title through a ref.
  const titleRef = React.useRef(title);
  React.useEffect(() => {
    titleRef.current = title;
  }, [title]);

  const saveNow = React.useCallback(async () => {
    const current = editorRef.current;
    if (!current) return;
    setSaveState("saving");
    const result = await saveDraftAction({
      workspaceId,
      spaceKey,
      pageId,
      title: titleRef.current.trim() || tc("untitledPage"),
      contentJson: current.getJSON(),
      baseVersionId: props.baseVersionId,
    });
    if (!result.ok) {
      setSaveState("unsaved");
      toast.error(result.error?.message ?? t("draftSaveFailed"));
      return;
    }
    setSaveState("saved");
  }, [workspaceId, spaceKey, pageId, props.baseVersionId, t, tc]);

  const markChanged = React.useCallback(() => {
    window.clearTimeout(timer.current);
    setSaveState("unsaved");
    timer.current = window.setTimeout(() => void saveNow(), 1500);
  }, [saveNow]);

  const publish = React.useCallback(
    async (overwrite: boolean) => {
      const current = editorRef.current;
      if (!current) return;
      setPublishing(true);
      const result = await publishAction({
        workspaceId,
        spaceKey,
        pageId,
        title: title.trim() || tc("untitledPage"),
        contentJson: current.getJSON(),
        message: versionMessage.trim() || null,
        baseVersionId: props.baseVersionId,
      });
      setPublishing(false);
      setPublishOpen(false);
      setVersionMessage("");
      if (!result.ok) {
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      window.clearTimeout(timer.current);
      setSaveState("saved");
      if (result.data.conflict && !overwrite) {
        // Re-render so the banner can show who saved the newer version.
        setConflict(true);
        router.refresh();
        return;
      }
      setConflict(false);
      toast.success(t("publishedVersion", { version: result.data.versionNumber }));
      router.push(`${base}/${pageId}`);
    },
    [base, workspaceId, spaceKey, pageId, title, versionMessage, props.baseVersionId, router, t, tc, terr],
  );

  const discardDraft = async () => {
    setDiscardOpen(false);
    const result = await discardDraftAction({ workspaceId, spaceKey, pageId });
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    window.clearTimeout(timer.current);
    editorRef.current?.commands.setContent(publishedHtml);
    setTitle(props.title);
    setSaveState("saved");
    toast.success(t("draftDiscarded"));
    router.refresh();
  };

  return (
    <div className="flex gap-5 p-5">
      <aside className="hidden w-48 shrink-0 lg:block">
        <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{tw("pageTreeAria")}</p>
        <SpaceTreeClient
          workspaceSlug={workspaceSlug}
          workspaceId={workspaceId}
          spaceKey={spaceKey}
          pages={props.pages}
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
                <Link href={`${base}/${pageId}`}>{props.title}</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>{t("edit")}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>

        <PageHeader
          title={title.trim() || tc("untitledPage")}
          meta={
            <span className="flex items-center gap-2">
              <span>{t("editing")}</span>
              <DraftSavedIndicator state={saveState} savedAt={tw("justNow")} />
              <span>{t("versionShort", { version: props.version })}</span>
            </span>
          }
          actions={
            <>
              <Button variant="secondary" onClick={() => setDiscardOpen(true)}>
                <Trash2 className="size-4" /> {t("discardDraft")}
              </Button>
              <Button onClick={() => setPublishOpen(true)}>{t("publish")}</Button>
            </>
          }
        />

        {conflict ? (
          <ConflictBanner
            editorName={props.editor}
            editedAt={props.updated}
            onViewTheirVersion={() => {
              setConflict(false);
              router.push(`${base}/${pageId}`);
            }}
            onOverwrite={() => void publish(true)}
          />
        ) : null}

        {props.hasDraft ? (
          <Alert variant="info">
            <AlertDescription>{t("resumedDraft")}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="page-title">{t("pageTitle")}</Label>
          <Input
            id="page-title"
            aria-label={t("pageTitle")}
            placeholder={tc("untitledPage")}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              markChanged();
            }}
          />
        </div>

        <EditorShell
          content={initialHtml}
          onChange={markChanged}
          onReady={(current) => {
            editorRef.current = current;
            setEditor(current);
          }}
          onUploadImage={async (file) => {
            try {
              const view = await uploadFile({ pageId }, file);
              return view.downloadUrl;
            } catch {
              toast.error(te("imageUploadFailed"));
              return null;
            }
          }}
          ai={
            props.aiEnabled
              ? { enabled: true, label: tai("summary.button"), onGenerate: (currentText) => setAiDialog({ open: true, currentText }) }
              : undefined
          }
        />
        <AiAssistDialog
          currentText={aiDialog.currentText}
          open={aiDialog.open}
          onOpenChange={(open) => setAiDialog((current) => ({ ...current, open }))}
          onInsert={insertAiDraft}
          onReplace={replaceAiDraft}
          labels={{ title: tai("summary.button"), description: tai("summary.description"), generate: tai("summary.generate") }}
          request={({ currentText, instruction }) =>
            assistPageSummaryAction({
              workspaceId,
              spaceKey,
              pageId,
              currentText: currentText || undefined,
              instruction: instruction || undefined,
            })
          }
        />
        <EditorNodes editor={editor} />

        <Alert variant="info">
          <AlertDescription>{t("formattingHint")}</AlertDescription>
        </Alert>
      </div>

      <Dialog open={publishOpen} onOpenChange={setPublishOpen}>
        <DialogContent>
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t("publishVersion", { version: props.version + 1 })}</DialogTitle>
              <DialogDescription>{t("publishDescription")}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="version-message">{t("versionMessage")}</Label>
              <Textarea
                id="version-message"
                placeholder={t("versionMessagePlaceholder")}
                value={versionMessage}
                onChange={(event) => setVersionMessage(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setPublishOpen(false)}>
                {t("cancel")}
              </Button>
              <Button disabled={publishing} onClick={() => void publish(false)}>
                {publishing ? t("publishing") : t("publish")}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discardDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void discardDraft()}
            >
              {t("discardDraft")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
