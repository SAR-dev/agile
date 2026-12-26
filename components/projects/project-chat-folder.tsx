"use client";

import { ChevronRight, Folder, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cleanFolderName, MAX_FOLDER_NAME_LENGTH } from "@/lib/ai/chat-limits";
import { cn } from "@/lib/utils";
import { ProjectChatEmojiGrid } from "./project-chat-emoji";
import { type ProjectChatFolder, useProjectChat } from "./project-chat-provider";

/** New folder, or a folder's name and emoji. */
export function ProjectChatFolderForm({ folder, onDone }: { folder: ProjectChatFolder | null; onDone: () => void }) {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { saveFolder } = useProjectChat();
  const [name, setName] = React.useState(folder?.name ?? "");
  const [emoji, setEmoji] = React.useState(folder?.emoji ?? null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    // After a closing menu has finished handing focus around.
    inputRef.current?.focus();
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);

  const save = async () => {
    const next = cleanFolderName(name);
    if (!next || saving) return;
    setSaving(true);
    setError(null);
    const result = await saveFolder(folder?.id ?? null, { name: next, emoji });
    setSaving(false);
    if (result.ok) onDone();
    else setError(result.message ?? t("folderError"));
  };

  return (
    <form
      className="flex flex-col gap-2 rounded-md border border-border p-2"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={(event) => {
        // Enter and Escape during an IME conversion belong to the conversion.
        const composing = event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
        if (composing) {
          if (event.key === "Enter") event.preventDefault();
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          onDone();
        }
      }}
    >
      <Input
        ref={inputRef}
        aria-label={t("folderName")}
        placeholder={t("folderName")}
        value={name}
        maxLength={MAX_FOLDER_NAME_LENGTH}
        // The panel reads this so Escape closes the form, not the panel.
        data-picker-open
        onChange={(event) => setName(event.target.value)}
      />
      <ProjectChatEmojiGrid value={emoji} onSelect={setEmoji} />
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={saving || !name.trim()}>
          {t("saveFolder")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onDone}>
          {tc("cancel")}
        </Button>
      </div>
    </form>
  );
}

type SectionProps = {
  folder: ProjectChatFolder;
  count: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
};

export function ProjectChatFolderSection({ folder, count, open, onToggle, children }: SectionProps) {
  const t = useTranslations("projectChat");
  const tc = useTranslations("common");
  const { deleteFolder } = useProjectChat();
  const [mode, setMode] = React.useState<"view" | "edit" | "delete">("view");
  const [failed, setFailed] = React.useState(false);
  const keepFocusRef = React.useRef(false);

  const choose = (next: "edit" | "delete") => {
    keepFocusRef.current = true;
    setFailed(false);
    setMode(next);
  };

  return (
    <section aria-label={folder.name}>
      {mode === "edit" ? (
        <ProjectChatFolderForm folder={folder} onDone={() => setMode("view")} />
      ) : mode === "delete" ? (
        <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted px-2 py-1.5">
          <span className="min-w-0 basis-full text-xs">{t("deleteFolderConfirm")}</span>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => void deleteFolder(folder.id).then((result) => setFailed(!result.ok))}
          >
            {t("delete")}
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setMode("view")}>
            {tc("cancel")}
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-2 py-1 text-left text-sm font-medium hover:bg-accent"
            aria-expanded={open}
            onClick={onToggle}
          >
            <ChevronRight className={cn("size-3.5 shrink-0", open && "rotate-90")} aria-hidden="true" />
            {folder.emoji ? <span aria-hidden="true">{folder.emoji}</span> : <Folder className="size-4 shrink-0" aria-hidden="true" />}
            <span className="truncate">{folder.name}</span>
            <span className="text-xs font-normal text-muted-foreground">{count}</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={t("folderOptions", { name: folder.name })}>
                <MoreHorizontal className="size-4" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              onCloseAutoFocus={(event) => {
                if (keepFocusRef.current) event.preventDefault();
                keepFocusRef.current = false;
              }}
            >
              <DropdownMenuItem onSelect={() => choose("edit")}>
                <Pencil aria-hidden="true" /> {t("editFolder")}
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => choose("delete")}>
                <Trash2 aria-hidden="true" /> {t("delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
      {failed ? (
        <p role="alert" className="px-2 py-1 text-xs text-destructive">
          {t("folderError")}
        </p>
      ) : null}
      {open ? <ul className="flex flex-col gap-0.5 pl-4">{children}</ul> : null}
    </section>
  );
}
