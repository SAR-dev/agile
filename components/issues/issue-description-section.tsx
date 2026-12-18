"use client";

import type { Editor } from "@tiptap/react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Suspense, useState } from "react";
import { assistIssueDescriptionAction } from "@/app/actions/ai";
import { searchLinkableIssuesAction } from "@/app/actions/issues";
import { fetchLinkEmbedAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { IssueChipData } from "@/components/wiki/editor/issue-node";
import { chipStatusFromCategory } from "@/components/wiki/editor/issue-node-base";
import { useMemberSearch } from "@/components/wiki/editor/use-member-search";
import type { EditorJson } from "@/components/wiki/editor-shell";

const AiAssistDialog = dynamic(() => import("@/components/ai/ai-assist-dialog").then((module) => module.AiAssistDialog), {
  ssr: false,
});

const DescriptionEditor = dynamic(() => import("@/components/wiki/editor-shell").then((module) => module.EditorShell), {
  ssr: false,
  loading: () => <Skeleton className="h-40 w-full rounded-lg border border-border" />,
});

export type IssueDescriptionSectionProps = {
  workspaceId: string;
  issueKey: string;
  descriptionContent: string | EditorJson;
  currentDescription: string | null;
  editing: boolean;
  dirty: boolean;
  saving: boolean;
  draftStale: boolean;
  aiEnabled: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => Promise<void>;
  onOverwriteDraft: () => void;
  onReady: (editor: Editor) => void;
  onChange: () => void;
  onUploadImage: (file: File) => Promise<string | null>;
  onInsertAiDraft: (text: string) => void;
  onReplaceAiDraft: (text: string) => void;
};

export function IssueDescriptionSection({
  workspaceId,
  issueKey,
  descriptionContent,
  currentDescription,
  editing,
  dirty,
  saving,
  draftStale,
  aiEnabled,
  onEdit,
  onCancel,
  onSave,
  onOverwriteDraft,
  onReady,
  onChange,
  onUploadImage,
  onInsertAiDraft,
  onReplaceAiDraft,
}: IssueDescriptionSectionProps) {
  const t = useTranslations("issues");
  const searchMembers = useMemberSearch(workspaceId);
  const searchIssues = async (query: string): Promise<IssueChipData[]> => {
    const result = await searchLinkableIssuesAction({ workspaceId, query });
    if (!result.ok) return [];
    return result.data.map((issue) => ({
      projectKey: issue.projectKey,
      number: issue.number,
      title: issue.title,
      status: chipStatusFromCategory(issue.category),
    }));
  };
  const [aiDialog, setAiDialog] = useState<{ open: boolean; currentText: string }>({ open: false, currentText: "" });

  return (
    <>
      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold">{t("description")}</h2>
          {editing ? (
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-muted-foreground sm:inline">{t("descriptionSaveHint")}</span>
              <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
                {t("cancel")}
              </Button>
              <Button type="button" size="sm" disabled={!dirty || saving} onClick={() => void onSave()}>
                {saving ? t("saving") : t("save")}
              </Button>
            </div>
          ) : (
            <Button type="button" size="sm" variant="secondary" onClick={onEdit}>
              {t("edit")}
            </Button>
          )}
        </div>
        {draftStale && editing ? (
          <div role="alert" className="flex flex-col gap-2 rounded-lg border border-border bg-muted p-3 text-sm">
            <p>{t("staleDraft")}</p>
            {currentDescription ? (
              <details>
                <summary className="cursor-pointer text-xs text-muted-foreground">{t("showCurrentDescription")}</summary>
                <p className="mt-1 whitespace-pre-wrap text-xs">{currentDescription}</p>
              </details>
            ) : null}
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={onCancel}>
                {t("discardDraft")}
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={onOverwriteDraft}>
                {t("overwriteDraft")}
              </Button>
            </div>
          </div>
        ) : null}
        <Suspense fallback={<Skeleton className="h-40 w-full rounded-lg border border-border" />}>
          <DescriptionEditor
            content={descriptionContent}
            editable={editing}
            placeholder={t("descriptionEmptyPlaceholder")}
            onSave={() => {
              if (dirty && !saving) void onSave();
            }}
            onReady={onReady}
            onChange={onChange}
            onUploadImage={onUploadImage}
            onSearchMembers={searchMembers}
            onSearchIssues={searchIssues}
            onFetchLinkEmbed={async (url) => {
              const result = await fetchLinkEmbedAction({ url });
              return result.ok ? result.data : null;
            }}
            ai={aiEnabled ? { enabled: true, onGenerate: (currentText) => setAiDialog({ open: true, currentText }) } : undefined}
          />
        </Suspense>
      </section>
      <AiAssistDialog
        currentText={aiDialog.currentText}
        open={aiDialog.open}
        onOpenChange={(open) => setAiDialog((current) => ({ ...current, open }))}
        onInsert={onInsertAiDraft}
        onReplace={onReplaceAiDraft}
        request={({ currentText, instruction }) =>
          assistIssueDescriptionAction({
            workspaceId,
            issueKey,
            currentText: currentText || undefined,
            instruction: instruction || undefined,
          })
        }
      />
    </>
  );
}
