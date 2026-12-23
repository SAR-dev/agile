"use client";

import { useTranslations } from "next-intl";
import { assistPageSummaryAction } from "@/app/actions/ai";
import { AiAssistDialog } from "@/components/ai/ai-assist-dialog";
import { draftParagraphs } from "@/lib/editor/draft";
import type { EditorRef } from "./editor-ref";

type AiAssistSectionProps = {
  workspaceId: string;
  spaceKey: string;
  pageId: string;
  editorRef: EditorRef;
  open: boolean;
  currentText: string;
  onOpenChange: (open: boolean) => void;
};

/** The AI assist dialog: builds the request and inserts or replaces the result. */
export function AiAssistSection({ workspaceId, spaceKey, pageId, editorRef, open, currentText, onOpenChange }: AiAssistSectionProps) {
  const tai = useTranslations("ai");

  const insertAiDraft = (text: string) => {
    const current = editorRef.current;
    if (!current) return;
    current.chain().focus().insertContent(draftParagraphs(text)).run();
  };

  const replaceAiDraft = (text: string) => {
    const current = editorRef.current;
    // The dialog awaits the AI request; the page can unmount before the result lands.
    if (!current || current.isDestroyed) return;
    current.commands.setContent({ type: "doc", content: draftParagraphs(text) });
  };

  return (
    <AiAssistDialog
      currentText={currentText}
      open={open}
      onOpenChange={onOpenChange}
      onInsert={insertAiDraft}
      onReplace={replaceAiDraft}
      labels={{ title: tai("summary.button"), description: tai("summary.description"), generate: tai("summary.generate") }}
      request={({ currentText: text, instruction }) =>
        assistPageSummaryAction({
          workspaceId,
          spaceKey,
          pageId,
          currentText: text || undefined,
          instruction: instruction || undefined,
        })
      }
    />
  );
}
