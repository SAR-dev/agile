"use client";

import { Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { DraftSavedIndicator, type DraftSaveState } from "@/components/wiki/draft-saved-indicator";

type EditorToolbarProps = {
  saveState: DraftSaveState;
  version: number;
  canSaveTemplate: boolean;
  /** Navigate away; the caller decides whether a confirm is needed. */
  onClose: () => void;
  onInsertTemplate: () => void;
  onSaveTemplate: () => void;
  onDiscard: () => void;
  onPublish: () => void;
};

/** The editor's right-hand toolbar actions. */
export function EditorToolbar({
  saveState,
  version,
  canSaveTemplate,
  onClose,
  onInsertTemplate,
  onSaveTemplate,
  onDiscard,
  onPublish,
}: EditorToolbarProps) {
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  const tc = useTranslations("common");
  return (
    <>
      <Button variant="ghost" size="sm" onClick={onInsertTemplate}>
        {t("insertTemplate")}
      </Button>
      {canSaveTemplate ? (
        <Button variant="ghost" size="sm" onClick={onSaveTemplate}>
          {t("saveAsTemplate")}
        </Button>
      ) : null}
      <DraftSavedIndicator state={saveState} savedAt={tw("justNow")} />
      <span className="text-xs text-muted-foreground">{t("versionShort", { version })}</span>
      <Button variant="secondary" size="sm" onClick={onDiscard}>
        <Trash2 className="size-4" /> {t("discardDraft")}
      </Button>
      <Button variant="ghost" size="sm" onClick={onClose}>
        <X className="size-4" /> {tc("close")}
      </Button>
      <Button size="sm" onClick={onPublish}>
        {t("publish")}
      </Button>
    </>
  );
}
