"use client";

import type { Editor } from "@tiptap/react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { getDraftAction } from "@/app/actions/wiki-pages";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ConflictBanner } from "@/components/wiki/conflict-banner";
import type { IssueChipData } from "@/components/wiki/editor/issue-node";
import { IssuePicker } from "@/components/wiki/editor/issue-picker";
import { useIssueSearch } from "@/components/wiki/editor/use-issue-search";
import { useMemberSearch } from "@/components/wiki/editor/use-member-search";
import type { TreePage } from "@/components/wiki/space-tree-client";
import type { WikiTemplate } from "@/components/wiki/template-picker";
import type { EditorJson } from "@/lib/issues/description";
import { AiAssistSection } from "./ai-assist-section";
import { EditorConfirmDialogs, InsertTemplateDialog, PublishDialog, SaveTemplateDialog } from "./editor-dialogs";
import { EditorToolbar } from "./editor-toolbar";
import { PageEditorPane } from "./page-editor-pane";
import { usePageDraft } from "./use-draft-lifecycle";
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
  const tc = useTranslations("common");
  const searchMembers = useMemberSearch(workspaceId);
  const searchIssues = useIssueSearch(workspaceId);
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
  const settleIssuePicker = (chip: IssueChipData | null) => {
    issuePickerResolve.current?.(chip);
    issuePickerResolve.current = null;
  };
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
  });
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [discardOpen, setDiscardOpen] = React.useState(false);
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
        workspaceSlug={workspaceSlug}
        workspaceId={workspaceId}
        spaceKey={spaceKey}
        pageId={pageId}
        pages={props.pages}
        initialContentJson={props.initialContentJson}
        editorRef={editorRef}
        editable={!discarding}
        onChange={markChanged}
        onPickIssue={pickIssue}
        onSearchIssues={searchIssues}
        onSearchMembers={searchMembers}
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
        sidebarLabel={tw("pageTreeAria")}
        toolbarRight={
          <EditorToolbar
            saveState={saveState}
            version={props.version}
            canSaveTemplate={props.canSaveTemplate}
            onInsertTemplate={() => setInsertOpen(true)}
            onSaveTemplate={() => setSaveTemplateOpen(true)}
            onDiscard={() => setDiscardOpen(true)}
            onPublish={() => setPublishOpen(true)}
            onClose={() => {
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
      </PageEditorPane>

      <IssuePicker
        open={issuePickerOpen}
        workspaceId={workspaceId}
        onOpenChange={(open) => {
          setIssuePickerOpen(open);
          if (!open) settleIssuePicker(null);
        }}
        onPick={settleIssuePicker}
      />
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
    </div>
  );
}
