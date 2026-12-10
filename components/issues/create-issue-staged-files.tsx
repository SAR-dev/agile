"use client";

import { Paperclip, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { formatBytes } from "@/lib/format/bytes";

export type StagedFile = { id: number; file: File };

export function CreateIssueStagedFiles({
  id,
  staged,
  onAddFiles,
  onRemove,
}: {
  id: string;
  staged: StagedFile[];
  onAddFiles: (files: File[]) => void;
  onRemove: (id: number) => void;
}) {
  const t = useTranslations("issues");
  return (
    <div className="mt-3 grid gap-1.5">
      <Label htmlFor={`${id}-files`}>{t("attachments")}</Label>
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 py-2">
        <Paperclip className="size-4 text-muted-foreground" aria-hidden="true" />
        <label htmlFor={`${id}-files`} className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
          {t("dropPasteBrowse")}
        </label>
        <input
          id={`${id}-files`}
          type="file"
          multiple
          className="sr-only"
          onChange={(event) => {
            const picked = Array.from(event.target.files ?? []);
            if (picked.length > 0) onAddFiles(picked);
            event.target.value = "";
          }}
        />
      </div>
      {staged.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {staged.map((entry) => (
            <li key={entry.id} className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{entry.file.name}</span>
              <span className="font-mono text-[11px] text-muted-foreground">{formatBytes(entry.file.size)}</span>
              <Button
                type="button"
                size="icon-sm"
                variant="ghost"
                aria-label={t("removeFile", { name: entry.file.name })}
                onClick={() => onRemove(entry.id)}
              >
                <X className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="text-[11px] text-muted-foreground">{t("uploadedAfterCreate")}</p>
    </div>
  );
}
