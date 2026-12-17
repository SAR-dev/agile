"use client";

import type { Editor, JSONContent } from "@tiptap/react";
import { Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { assistPageSummaryAction } from "@/app/actions/ai";
import { searchLinkableIssuesAction } from "@/app/actions/issues";
import {
  createTemplateFromPageAction,
  discardDraftAction,
  fetchLinkEmbedAction,
  getDraftAction,
  publishAction,
  saveDraftAction,
} from "@/app/actions/wiki-pages";
import { AiAssistDialog } from "@/components/ai/ai-assist-dialog";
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
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConflictBanner } from "@/components/wiki/conflict-banner";
import { DraftSavedIndicator, type DraftSaveState } from "@/components/wiki/draft-saved-indicator";
import type { IssueChipData } from "@/components/wiki/editor/issue-node";
import { chipStatusFromCategory } from "@/components/wiki/editor/issue-node-base";
import { IssuePicker } from "@/components/wiki/editor/issue-picker";
import { PageEditor } from "@/components/wiki/editor/page-editor";
import { useMemberSearch } from "@/components/wiki/editor/use-member-search";
import type { TreePage } from "@/components/wiki/space-tree-client";
import { SpaceTreeClient } from "@/components/wiki/space-tree-client";
import { TemplatePicker, type WikiTemplate } from "@/components/wiki/template-picker";
import { uploadFile } from "@/lib/attachments/upload-client";
import { draftParagraphs } from "@/lib/editor/draft";
import { plainEditorJson } from "@/lib/editor/plain-json";
import type { EditorJson } from "@/lib/issues/description";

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
  /** Workspace templates offered by Insert template (A7). */
  templates: {
    id: string;
    name: string;
    description: string | null;
    icon?: WikiTemplate["icon"];
    contentJson: Record<string, unknown> | null;
  }[];
  /** Save-as-template is owner-gated in the service; hide the action otherwise. */
  canSaveTemplate: boolean;
};

export function PageEditorClient(props: PageEditorClientProps) {
  const { workspaceSlug, workspaceId, spaceKey, pageId } = props;
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const tai = useTranslations("ai");
  const te = useTranslations("editor");
  const terr = useTranslations("errors");
  const tc = useTranslations("common");
  const [aiDialog, setAiDialog] = React.useState<{ open: boolean; currentText: string }>({ open: false, currentText: "" });
  const issuePickerResolve = React.useRef<((chip: IssueChipData | null) => void) | null>(null);
  const [issuePickerOpen, setIssuePickerOpen] = React.useState(false);
  const pickIssue = React.useCallback(
    () =>
      new Promise<IssueChipData | null>((resolve) => {
        issuePickerResolve.current = resolve;
        setIssuePickerOpen(true);
      }),
    [],
  );
  const searchMembers = useMemberSearch(workspaceId);
  const searchIssues = React.useCallback(
    async (query: string): Promise<IssueChipData[]> => {
      const result = await searchLinkableIssuesAction({ workspaceId, query });
      if (!result.ok) return [];
      return result.data.map((issue) => ({
        projectKey: issue.projectKey,
        number: issue.number,
        title: issue.title,
        status: chipStatusFromCategory(issue.category),
      }));
    },
    [workspaceId],
  );
  const settleIssuePicker = (chip: IssueChipData | null) => {
    issuePickerResolve.current?.(chip);
    issuePickerResolve.current = null;
  };
  const [title, setTitle] = React.useState(props.title);
  const [saveState, setSaveState] = React.useState<DraftSaveState>("saved");
  const [conflict, setConflict] = React.useState(false);
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [discarding, setDiscarding] = React.useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = React.useState(false);
  const [publishing, setPublishing] = React.useState(false);
  const [insertOpen, setInsertOpen] = React.useState(false);
  const [insertTemplateId, setInsertTemplateId] = React.useState<string | null>(null);
  const [saveTemplateOpen, setSaveTemplateOpen] = React.useState(false);
  const [templateName, setTemplateName] = React.useState(props.title);
  const [templateDescription, setTemplateDescription] = React.useState("");
  const [savingTemplate, setSavingTemplate] = React.useState(false);
  const [versionMessage, setVersionMessage] = React.useState("");
  const editorRef = React.useRef<Editor | null>(null);
  const titleAreaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const timer = React.useRef<number | undefined>(undefined);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;

  React.useEffect(() => () => window.clearTimeout(timer.current), []);

  // Auto-grow the borderless title field as its (wrapped) text grows.
  const growTitle = React.useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);
  React.useEffect(() => {
    growTitle(titleAreaRef.current);
  }, [growTitle]);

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

  // Sequenced saves: a completion from an older save must never overwrite
  // the state of a newer one, and edits made during a flight re-save.
  const saveSeqRef = React.useRef(0);
  const dirtyRef = React.useRef(false);

  const saveNow = React.useCallback(async () => {
    const current = editorRef.current;
    if (!current) return;
    const seq = ++saveSeqRef.current;
    dirtyRef.current = false;
    setSaveState("saving");
    const result = await saveDraftAction({
      workspaceId,
      spaceKey,
      pageId,
      title: titleRef.current.trim() || tc("untitledPage"),
      contentJson: plainEditorJson(current),
      baseVersionId: props.baseVersionId,
    });
    if (seq !== saveSeqRef.current) return;
    if (!result.ok) {
      setSaveState("unsaved");
      toast.error(result.error?.message ?? t("draftSaveFailed"));
      return;
    }
    if (dirtyRef.current) {
      void saveNowRef.current?.();
      return;
    }
    setSaveState("saved");
  }, [workspaceId, spaceKey, pageId, props.baseVersionId, t, tc]);
  const saveNowRef = React.useRef(saveNow);
  saveNowRef.current = saveNow;

  const markChanged = React.useCallback(() => {
    dirtyRef.current = true;
    window.clearTimeout(timer.current);
    setSaveState("unsaved");
    timer.current = window.setTimeout(() => void saveNow(), 1500);
  }, [saveNow]);

  // Warn on tab close / navigation while a draft is unsaved or saving.
  React.useEffect(() => {
    if (saveState === "saved") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);

  const publish = React.useCallback(
    async (overwrite: boolean) => {
      const current = editorRef.current;
      if (!current || publishing) return;
      setPublishing(true);
      const result = await publishAction({
        workspaceId,
        spaceKey,
        pageId,
        title: title.trim() || tc("untitledPage"),
        contentJson: plainEditorJson(current),
        message: versionMessage.trim() || null,
        baseVersionId: props.baseVersionId,
        force: overwrite,
      });
      if (!result.ok) {
        // Keep the dialog and the typed version message so the user can retry.
        setPublishing(false);
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      window.clearTimeout(timer.current);
      setSaveState("saved");
      if (result.data.conflict && !overwrite) {
        setPublishing(false);
        setPublishOpen(false);
        // Keep the message: an overwrite retry from the banner reuses it.
        // Re-render so the banner can show who saved the newer version.
        setConflict(true);
        router.refresh();
        return;
      }
      setPublishOpen(false);
      setVersionMessage("");
      setConflict(false);
      toast.success(t("publishedVersion", { version: result.data.versionNumber }));
      router.push(`${base}/${pageId}`);
    },
    [base, workspaceId, spaceKey, pageId, title, versionMessage, props.baseVersionId, router, t, tc, terr, publishing],
  );

  const discardDraft = async () => {
    if (discarding) return;
    setDiscarding(true);
    try {
      const result = await discardDraftAction({ workspaceId, spaceKey, pageId });
      if (!result.ok) {
        // Dialog stays open and the draft stays put so the user can retry.
        toast.error(result.error?.message ?? terr("internal"));
        return;
      }
      setDiscardOpen(false);
      window.clearTimeout(timer.current);
      dirtyRef.current = false;
      saveSeqRef.current += 1;
      editorRef.current?.commands.setContent((props.publishedContentJson ?? "") as EditorJson);
      setTitle(props.title);
      requestAnimationFrame(() => growTitle(titleAreaRef.current));
      setSaveState("saved");
      toast.success(t("draftDiscarded"));
      router.refresh();
    } finally {
      setDiscarding(false);
    }
  };

  const insertTemplate = () => {
    const current = editorRef.current;
    const template = props.templates.find((item) => item.id === insertTemplateId);
    const nodes = template?.contentJson?.content;
    if (!current || !Array.isArray(nodes) || nodes.length === 0) {
      toast.error(t("templateNoContent"));
      return;
    }
    current
      .chain()
      .focus()
      .insertContent(nodes as JSONContent[])
      .run();
    setInsertOpen(false);
    markChanged();
  };

  const saveAsTemplate = async () => {
    const current = editorRef.current;
    if (!current) return;
    setSavingTemplate(true);
    const result = await createTemplateFromPageAction({
      workspaceId,
      spaceKey,
      pageId,
      name: templateName.trim() || props.title,
      description: templateDescription.trim() || null,
      contentJson: plainEditorJson(current),
    });
    setSavingTemplate(false);
    if (!result.ok) {
      toast.error(result.error?.message ?? terr("internal"));
      return;
    }
    setSaveTemplateOpen(false);
    toast.success(t("templateSaved"));
  };

  return (
    <div className="flex flex-col">
      <PageEditor
        content={(props.initialContentJson ?? undefined) as EditorJson | undefined}
        onChange={markChanged}
        onReady={(current) => {
          editorRef.current = current;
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
        onPickIssue={pickIssue}
        onSearchIssues={searchIssues}
        onSearchMembers={searchMembers}
        onFetchLinkEmbed={async (url) => {
          const result = await fetchLinkEmbedAction({ url });
          if (!result.ok) {
            toast.error(result.error?.message ?? te("linkEmbedFailed"));
            return null;
          }
          return result.data;
        }}
        editable={!discarding}
        onAiAssist={props.aiEnabled ? (currentText) => setAiDialog({ open: true, currentText }) : undefined}
        aiLabel={props.aiEnabled ? tai("summary.button") : undefined}
        sidebar={
          <>
            <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{tw("pageTreeAria")}</p>
            <SpaceTreeClient
              workspaceSlug={workspaceSlug}
              workspaceId={workspaceId}
              spaceKey={spaceKey}
              pages={props.pages}
              canEdit
              className="mt-2"
            />
          </>
        }
        toolbarRight={
          <>
            <Button variant="ghost" size="sm" onClick={() => setInsertOpen(true)}>
              {t("insertTemplate")}
            </Button>
            {props.canSaveTemplate ? (
              <Button variant="ghost" size="sm" onClick={() => setSaveTemplateOpen(true)}>
                {t("saveAsTemplate")}
              </Button>
            ) : null}
            <DraftSavedIndicator state={saveState} savedAt={tw("justNow")} />
            <span className="text-xs text-muted-foreground">{t("versionShort", { version: props.version })}</span>
            <Button variant="secondary" size="sm" onClick={() => setDiscardOpen(true)}>
              <Trash2 className="size-4" /> {t("discardDraft")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                if (saveState === "saved") {
                  router.push(`${base}/${pageId}`);
                } else {
                  setCloseConfirmOpen(true);
                }
              }}
            >
              <X className="size-4" /> {tc("close")}
            </Button>
            <Button size="sm" onClick={() => setPublishOpen(true)}>
              {t("publish")}
            </Button>
          </>
        }
      >
        {conflict ? (
          <ConflictBanner
            editorName={props.editor}
            editedAt={props.updated}
            disabled={publishing}
            onViewTheirVersion={() => {
              setConflict(false);
              router.push(`${base}/${pageId}`);
            }}
            onCopyMyChanges={async () => {
              try {
                await navigator.clipboard.writeText(editorRef.current?.getText() ?? "");
                toast.success(tc("copied"));
              } catch {
                toast.error(tc("copyFailed"));
              }
            }}
            onOverwrite={() => {
              void (async () => {
                // The server keeps my pre-merge document, so Overwrite also
                // works after a reload; it republishes MY version, not the merge.
                const draft = await getDraftAction({ workspaceId, spaceKey, pageId }).catch(() => null);
                const stash = draft?.ok ? draft.data?.premergeContentJson : null;
                if (stash) editorRef.current?.commands.setContent(stash as EditorJson, { emitUpdate: false });
                await publish(true);
              })();
            }}
          />
        ) : null}

        {props.hasDraft ? (
          <Alert variant="info" className="mb-4">
            <AlertDescription>{t("resumedDraft")}</AlertDescription>
          </Alert>
        ) : null}

        <h1 className="sr-only">{title || t("giveTitle")}</h1>
        <textarea
          ref={titleAreaRef}
          id="page-title"
          aria-label={t("pageTitle")}
          placeholder={t("giveTitle")}
          value={title}
          rows={1}
          onChange={(event) => {
            setTitle(event.target.value);
            growTitle(event.currentTarget);
            markChanged();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              editorRef.current?.chain().focus().run();
            }
          }}
          className="w-full resize-none rounded-md bg-transparent text-2xl font-semibold outline-none placeholder:text-muted-foreground/60 focus-visible:ring-2 focus-visible:ring-ring/40"
        />
      </PageEditor>

      <IssuePicker
        open={issuePickerOpen}
        workspaceId={workspaceId}
        onOpenChange={(open) => {
          setIssuePickerOpen(open);
          if (!open) settleIssuePicker(null);
        }}
        onPick={settleIssuePicker}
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

      <Dialog open={insertOpen} onOpenChange={setInsertOpen}>
        <DialogContent>
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t("insertTemplate")}</DialogTitle>
            </DialogHeader>
            <TemplatePicker
              templates={props.templates.map((template) => ({
                id: template.id,
                title: template.name,
                description: template.description ?? "",
                icon: template.icon,
              }))}
              selectedId={insertTemplateId ?? undefined}
              onSelect={(id) => setInsertTemplateId(id === "blank" ? null : id)}
            />
            <DialogFooter>
              <Button type="button" variant="secondary" onClick={() => setInsertOpen(false)}>
                {t("cancel")}
              </Button>
              <Button disabled={!insertTemplateId} onClick={insertTemplate}>
                {t("insert")}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={saveTemplateOpen}
        onOpenChange={(open) => {
          if (!open && savingTemplate) return;
          setSaveTemplateOpen(open);
        }}
      >
        <DialogContent>
          <div className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>{t("saveAsTemplate")}</DialogTitle>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="save-template-name">{t("templateName")}</Label>
              <Input
                id="save-template-name"
                value={templateName}
                maxLength={120}
                disabled={savingTemplate}
                onChange={(event) => setTemplateName(event.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="save-template-description">{t("templateDescription")}</Label>
              <Input
                id="save-template-description"
                value={templateDescription}
                maxLength={500}
                disabled={savingTemplate}
                onChange={(event) => setTemplateDescription(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={savingTemplate} onClick={() => setSaveTemplateOpen(false)}>
                {t("cancel")}
              </Button>
              <Button disabled={savingTemplate || !templateName.trim()} onClick={() => void saveAsTemplate()}>
                {t("saveAsTemplate")}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={publishOpen}
        onOpenChange={(open) => {
          if (!open && publishing) return;
          setPublishOpen(open);
        }}
      >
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
                disabled={publishing}
                onChange={(event) => setVersionMessage(event.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={publishing} onClick={() => setPublishOpen(false)}>
                {t("cancel")}
              </Button>
              <Button disabled={publishing} onClick={() => void publish(false)}>
                {publishing ? t("publishing") : t("publish")}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={closeConfirmOpen}
        onOpenChange={(open) => {
          if (!open && discarding) return;
          setCloseConfirmOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("closeUnsavedTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("closeUnsavedBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={discarding}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={discarding}
              onClick={(event) => {
                event.preventDefault();
                setCloseConfirmOpen(false);
                window.clearTimeout(timer.current);
                router.push(`${base}/${pageId}`);
              }}
            >
              {t("closeAnyway")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={discardOpen}
        onOpenChange={(open) => {
          if (!open && discarding) return;
          setDiscardOpen(open);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("discardDescription")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={discarding}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={discarding}
              aria-busy={discarding || undefined}
              onClick={(event) => {
                event.preventDefault();
                void discardDraft();
              }}
            >
              {t("discardDraft")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
