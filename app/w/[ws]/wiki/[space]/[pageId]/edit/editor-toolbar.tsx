"use client";

import { Archive, MoreHorizontal, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DraftSavedIndicator, type DraftSaveState } from "@/components/wiki/draft-saved-indicator";

type EditorToolbarProps = {
  saveState: DraftSaveState;
  version: number;
  canSaveTemplate: boolean;
  /** Leave the editor for the published page; the caller decides whether a confirm is needed. */
  onDone: () => void;
  onInsertTemplate: () => void;
  onSaveTemplate: () => void;
  onDiscard: () => void;
  onArchive: () => void;
  onPublish: () => void;
};

/**
 * The editor's right-hand actions, kept to one short row: saved state, version, a "..." menu
 * (Insert template, Save as template, Discard draft), Done and the primary Publish.
 */
export function EditorToolbar({
  saveState,
  version,
  canSaveTemplate,
  onDone,
  onInsertTemplate,
  onSaveTemplate,
  onDiscard,
  onArchive,
  onPublish,
}: EditorToolbarProps) {
  const t = useTranslations("wikiPage");
  const tw = useTranslations("wiki");
  return (
    <>
      <div className="mr-auto flex min-w-0 items-center gap-2 md:mr-0">
        <DraftSavedIndicator state={saveState} savedAt={tw("justNow")} />
        <span className="text-xs whitespace-nowrap text-muted-foreground">{t("versionShort", { version })}</span>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t("moreEditorActions")}>
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onInsertTemplate}>{t("insertTemplate")}</DropdownMenuItem>
          {canSaveTemplate ? <DropdownMenuItem onSelect={onSaveTemplate}>{t("saveAsTemplate")}</DropdownMenuItem> : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onDiscard}>
            <Trash2 className="size-4" /> {t("discardDraft")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={onArchive}>
            <Archive className="size-4" /> {t("archivePage")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button variant="ghost" size="sm" onClick={onDone}>
        {t("done")}
      </Button>
      <Button size="sm" onClick={onPublish}>
        {t("publish")}
      </Button>
    </>
  );
}
