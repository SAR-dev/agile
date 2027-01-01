"use client";

import type { Editor } from "@tiptap/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { archivePageAction, getDraftAction, pageLinkResolveAction } from "@/app/actions/wiki-pages";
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
import { ConflictBanner } from "@/components/wiki/conflict-banner";
import { PagePicker } from "@/components/wiki/editor/page-picker";
import type { TicketChipData } from "@/components/wiki/editor/ticket-node";
import { TicketPicker } from "@/components/wiki/editor/ticket-picker";
import { useMemberSearch } from "@/components/wiki/editor/use-member-search";
import { usePageSearch } from "@/components/wiki/editor/use-page-search";
import { useTicketChipSearch } from "@/components/wiki/editor/use-ticket-chip-search";
import type { PageCrumb } from "@/components/wiki/page-breadcrumb";
import type { WikiTemplate } from "@/components/wiki/template-picker";
import type { EditorJson } from "@/lib/tickets/description";
import type { LinkablePage, PageLinkTarget } from "@/lib/wiki/page-links";
import { AiAssistSection } from "./ai-assist-section";
import { EditorConfirmDialogs, InsertTemplateDialog, PublishDialog, SaveTemplateDialog } from "./editor-dialogs";
import { EditorToolbar } from "./editor-toolbar";
import { PageEditorPane } from "./page-editor-pane";
import { usePageDraft } from "./use-draft-lifecycle";
import { usePicker } from "./use-editor-picker";
import { useTemplateDialogs } from "./use-template-dialogs";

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
  breadcrumb: PageCrumb[];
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
  /** Resolved labels for the page links in the starting content, keyed by page id. */
  initialPageLinks?: Record<string, PageLinkTarget>;
};

export function PageEditorClient(props: PageEditorClientProps) {
  const { workspaceSlug, workspaceId, spaceKey, pageId } = props;
  const router = useRouter();
  const t = useTranslations("wikiPage");
  const terr = useTranslations("errors");
  const tai = useTranslations("ai");
  const tc = useTranslations("common");
  const searchMembers = useMemberSearch(workspaceId);
  const searchTickets = useTicketChipSearch(workspaceId);
  const searchPages = usePageSearch(workspaceId);
  const resolvePages = React.useCallback(
    async (ids: string[]): Promise<PageLinkTarget[]> => {
      const result = await pageLinkResolveAction({ workspaceId, ids });
      return result.ok ? result.data : [];
    },
    [workspaceId],
  );
  const ticketPicker = usePicker<TicketChipData>();
  const pagePicker = usePicker<LinkablePage>();
  const [aiDialog, setAiDialog] = React.useState<{ open: boolean; currentText: string }>({ open: false, currentText: "" });
  const editorRef = React.useRef<Editor | null>(null);
  const timer = React.useRef<number | undefined>(undefined);
  const base = `/w/${workspaceSlug}/wiki/${spaceKey}`;
  const {
    title,
    setTitle,
    titleAreaRef,
    growTitle,
    saveState,
    conflict,
    setConflict,
    publishing,
    discarding,
    versionMessage,
    setVersionMessage,
    markChanged,
    publish,
    discardDraft,
    redactImage,
  } = usePageDraft({
    workspaceSlug,
    workspaceId,
    spaceKey,
    pageId,
    savedTitle: props.title,
    publishedContentJson: props.publishedContentJson,
    baseVersionId: props.baseVersionId,
    editorRef,
    onDiscarded: () => setDiscardOpen(false),
    onPublished: () => setPublishOpen(false),
  });
  const [publishOpen, setPublishOpen] = React.useState(false);
  // The conflict banner lives in the page, not in the dialog, so the confirm dialog
  // has to step aside for it — the pre-split editor closed it on a conflict and the
  // split into use-draft-lifecycle dropped that call.
  React.useEffect(() => {
    if (conflict && !publishing) setPublishOpen(false);
  }, [conflict, publishing]);
  const [discardOpen, setDiscardOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [archiving, setArchiving] = React.useState(false);
  const [closeConfirmOpen, setCloseConfirmOpen] = React.useState(false);
  const {
    insertOpen,
    setInsertOpen,
    insertTemplateId,
    setInsertTemplateId,
    insertTemplate,
    saveTemplateOpen,
    setSaveTemplateOpen,
    templateName,
    setTemplateName,
    templateDescription,
    setTemplateDescription,
    savingTemplate,
    saveAsTemplate,
  } = useTemplateDialogs({
    workspaceId,
    spaceKey,
    pageId,
    title: props.title,
    templates: props.templates,
    editorRef,
    onInserted: markChanged,
  });

  return (
    <div className="flex flex-col">
      <PageEditorPane
        pageId={pageId}
        breadcrumb={props.breadcrumb}
        initialContentJson={props.initialContentJson}
        contentSyncPaused={saveState !== "saved"}
        editorRef={editorRef}
        editable={!discarding}
        onChange={markChanged}
        onImageRedacted={redactImage}
        onPickTicket={ticketPicker.pick}
        onSearchTickets={searchTickets}
        onSearchMembers={searchMembers}
        onPickPage={pagePicker.pick}
        onSearchPages={searchPages}
        onResolvePages={resolvePages}
        initialPageLinks={props.initialPageLinks}
        onAiAssist={props.aiEnabled ? (currentText) => setAiDialog({ open: true, currentText }) : undefined}
        aiLabel={props.aiEnabled ? tai("summary.button") : undefined}
        title={title}
        onTitleChange={(value) => {
          setTitle(value);
          markChanged();
        }}
        titleAreaRef={titleAreaRef}
        growTitle={growTitle}
        titleLabel={t("pageTitle")}
        titlePlaceholder={t("giveTitle")}
        toolbarRight={
          <EditorToolbar
            saveState={saveState}
            version={props.version}
            canSaveTemplate={props.canSaveTemplate}
            onInsertTemplate={() => setInsertOpen(true)}
            onSaveTemplate={() => setSaveTemplateOpen(true)}
            onDiscard={() => setDiscardOpen(true)}
            onArchive={() => setArchiveOpen(true)}
            onPublish={() => setPublishOpen(true)}
            onDone={() => {
              if (saveState === "saved") {
                router.push(`${base}/${pageId}`);
              } else {
                setCloseConfirmOpen(true);
              }
            }}
          />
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
                // `getDraftAction` awaits the server; the editor can be destroyed before it resolves.
                if (stash && editorRef.current && !editorRef.current.isDestroyed) {
                  editorRef.current.commands.setContent(stash as EditorJson, { emitUpdate: false });
                }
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
      </PageEditorPane>

      <TicketPicker
        open={ticketPicker.open}
        workspaceId={workspaceId}
        onOpenChange={ticketPicker.onOpenChange}
        onPick={ticketPicker.settle}
      />
      <PagePicker open={pagePicker.open} search={searchPages} onOpenChange={pagePicker.onOpenChange} onPick={pagePicker.settle} />
      <AiAssistSection
        workspaceId={workspaceId}
        spaceKey={spaceKey}
        pageId={pageId}
        editorRef={editorRef}
        open={aiDialog.open}
        currentText={aiDialog.currentText}
        onOpenChange={(open) => setAiDialog((current) => ({ ...current, open }))}
      />

      <InsertTemplateDialog
        open={insertOpen}
        onOpenChange={setInsertOpen}
        templates={props.templates}
        selectedId={insertTemplateId}
        onSelect={setInsertTemplateId}
        onInsert={insertTemplate}
      />

      <SaveTemplateDialog
        open={saveTemplateOpen}
        onOpenChange={setSaveTemplateOpen}
        name={templateName}
        onNameChange={setTemplateName}
        description={templateDescription}
        onDescriptionChange={setTemplateDescription}
        saving={savingTemplate}
        onSave={() => void saveAsTemplate()}
      />

      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        nextVersion={props.version + 1}
        message={versionMessage}
        onMessageChange={setVersionMessage}
        publishing={publishing}
        onPublish={() => void publish(false)}
      />

      <EditorConfirmDialogs
        closeOpen={closeConfirmOpen}
        onCloseOpenChange={setCloseConfirmOpen}
        onCloseAnyway={() => {
          setCloseConfirmOpen(false);
          window.clearTimeout(timer.current);
          router.push(`${base}/${pageId}`);
        }}
        discardOpen={discardOpen}
        onDiscardOpenChange={setDiscardOpen}
        onDiscard={() => void discardDraft()}
        discarding={discarding}
      />

      <AlertDialog open={archiveOpen} onOpenChange={(open) => !archiving && setArchiveOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("archiveTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("archiveBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={archiving}
              aria-busy={archiving || undefined}
              onClick={(event) => {
                event.preventDefault();
                if (archiving) return;
                setArchiving(true);
                void archivePageAction({ workspaceId: props.workspaceId, pageId: props.pageId })
                  .then((result) => {
                    if (!result.ok) {
                      toast.error(result.error.message);
                      return;
                    }
                    setArchiveOpen(false);
                    toast.success(t("pageArchived"));
                    window.clearTimeout(timer.current);
                    router.push(base);
                  })
                  .catch(() => toast.error(terr("unexpected")))
                  .finally(() => setArchiving(false));
              }}
            >
              {t("archive")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
