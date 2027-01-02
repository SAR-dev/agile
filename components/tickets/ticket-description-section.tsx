"use client";

import type { Editor } from "@tiptap/react";
import { Pencil } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { type MouseEvent as ReactMouseEvent, Suspense, useState } from "react";
import { assistTicketDescriptionAction } from "@/app/actions/ai";
import { fetchLinkEmbedAction } from "@/app/actions/wiki-pages";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMemberSearch } from "@/components/wiki/editor/use-member-search";
import { useTicketChipSearch } from "@/components/wiki/editor/use-ticket-chip-search";
import type { EditorJson } from "@/components/wiki/editor-shell";
import { cn } from "@/lib/utils";

const AiAssistDialog = dynamic(() => import("@/components/ai/ai-assist-dialog").then((module) => module.AiAssistDialog), {
  ssr: false,
});

const DescriptionEditor = dynamic(() => import("@/components/wiki/editor-shell").then((module) => module.EditorShell), {
  ssr: false,
  loading: () => <Skeleton className="h-12 w-full rounded-md" />,
});

/** Double clicks on these keep their own meaning (follow a link, open an image, toggle a section) and never start editing. */
const OWN_CLICK = "a, button, input, textarea, select, label, summary, img, video, audio, [role='button']";

export type TicketDescriptionSectionProps = {
  workspaceId: string;
  ticketKey: string;
  descriptionContent: string | EditorJson;
  currentDescription: string | null;
  editing: boolean;
  dirty: boolean;
  saving: boolean;
  draftStale: boolean;
  aiEnabled: boolean;
  /** Docked panel renders the description without an Edit affordance. */
  readOnly?: boolean;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => Promise<void>;
  onOverwriteDraft: () => void;
  onReady: (editor: Editor) => void;
  onChange: () => void;
  onUploadImage: (file: File) => Promise<string | null>;
  onImageRedacted: (attachmentId: string) => void;
  onInsertAiDraft: (text: string) => void;
  onReplaceAiDraft: (text: string) => void;
};

export function TicketDescriptionSection({
  workspaceId,
  ticketKey,
  descriptionContent,
  currentDescription,
  editing,
  dirty,
  saving,
  draftStale,
  aiEnabled,
  readOnly = false,
  onEdit,
  onCancel,
  onSave,
  onOverwriteDraft,
  onReady,
  onChange,
  onUploadImage,
  onImageRedacted,
  onInsertAiDraft,
  onReplaceAiDraft,
}: TicketDescriptionSectionProps) {
  const t = useTranslations("tickets");
  const searchMembers = useMemberSearch(workspaceId);
  const searchTickets = useTicketChipSearch(workspaceId);
  const [aiDialog, setAiDialog] = useState<{ open: boolean; currentText: string }>({ open: false, currentText: "" });
  const startEditingFromDoubleClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest(OWN_CLICK)) return;
    // The browser selects the word under a double click; drop that before the editor opens.
    window.getSelection()?.removeAllRanges();
    onEdit();
  };

  return (
    <>
      <section className="group/description flex flex-col gap-2">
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
          ) : readOnly ? null : (
            // Icon only: it appears on hover or keyboard focus, and is always there on touch screens.
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t("edit")}
              title={t("edit")}
              onClick={onEdit}
              className="text-muted-foreground opacity-0 transition-opacity group-hover/description:opacity-100 focus-visible:opacity-100"
            >
              <Pencil className="size-4" aria-hidden="true" />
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
        {/* Reading: double click the text to edit. The pencil above and the `E` shortcut are the keyboard routes. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the wrapper delegates edit interaction while its nested editor controls remain real controls */}
        <div
          // Same spacing in both modes, so the text does not move when editing starts.
          className={cn("-mx-2 rounded-md px-2 py-1", !editing && "touch-manipulation")}
          title={readOnly || editing ? undefined : t("editDescriptionHint")}
          onDoubleClick={readOnly || editing ? undefined : startEditingFromDoubleClick}
          role={readOnly || editing ? undefined : "button"}
          tabIndex={readOnly || editing ? undefined : 0}
          onKeyDown={
            readOnly || editing
              ? undefined
              : (event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  onEdit();
                }
          }
        >
          <Suspense fallback={<Skeleton className="h-12 w-full rounded-md" />}>
            <DescriptionEditor
              content={descriptionContent}
              editable={editing}
              emptyFallback={
                <button
                  type="button"
                  onClick={(event) => {
                    if (event.detail === 0) onEdit();
                  }}
                  onDoubleClick={onEdit}
                  className="w-full rounded-md py-1 text-left text-sm text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {t("descriptionEmptyPlaceholder")}
                </button>
              }
              onSave={() => {
                if (dirty && !saving) void onSave();
              }}
              onReady={onReady}
              onChange={onChange}
              onUploadImage={onUploadImage}
              onImageRedacted={onImageRedacted}
              onSearchMembers={searchMembers}
              onSearchTickets={searchTickets}
              onFetchLinkEmbed={async (url) => {
                const result = await fetchLinkEmbedAction({ url });
                return result.ok ? result.data : null;
              }}
              ai={aiEnabled ? { enabled: true, onGenerate: (currentText) => setAiDialog({ open: true, currentText }) } : undefined}
            />
          </Suspense>
        </div>
      </section>
      <AiAssistDialog
        currentText={aiDialog.currentText}
        open={aiDialog.open}
        onOpenChange={(open) => setAiDialog((current) => ({ ...current, open }))}
        onInsert={onInsertAiDraft}
        onReplace={onReplaceAiDraft}
        request={({ currentText, instruction }) =>
          assistTicketDescriptionAction({
            workspaceId,
            ticketKey,
            currentText: currentText || undefined,
            instruction: instruction || undefined,
          })
        }
      />
    </>
  );
}
