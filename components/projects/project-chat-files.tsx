"use client";

import { FileText, Loader2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ChatFileView, isChatImageName } from "@/lib/ai/chat-file-limits";

/** A file in the composer. `id` exists once the server has accepted it. */
export type PendingChatFile = { key: string; name: string; sizeBytes: number; id?: string; error?: string };

const CHIP = "flex max-w-full items-center gap-1 rounded-md bg-muted py-0.5 pr-1 pl-2 text-xs";

export function PendingFileChips({ files, onRemove }: { files: PendingChatFile[]; onRemove: (file: PendingChatFile) => void }) {
  const t = useTranslations("projectChat");
  if (files.length === 0) return null;
  return (
    <ul aria-label={t("files")} className="flex flex-wrap gap-1.5 px-1 pb-1.5">
      {files.map((file) => (
        <li key={file.key} className={CHIP}>
          {file.id || file.error ? (
            <FileText className="size-3 shrink-0" aria-hidden="true" />
          ) : (
            <Loader2 className="size-3 shrink-0 animate-spin" aria-label={t("uploading")} />
          )}
          <span className="max-w-48 truncate">{file.name}</span>
          {file.error ? (
            <span role="alert" className="text-destructive">
              {file.error}
            </span>
          ) : null}
          <button
            type="button"
            aria-label={t("removeFile", { name: file.name })}
            onClick={() => onRemove(file)}
            className="rounded p-0.5 hover:bg-background"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Saved files as download links: a question's uploads, or the files of what a reply referenced. */
export function FileLinks({ label, files, base }: { label: string; files: ChatFileView[]; base: "attachments" | "ai-chat-files" }) {
  return (
    <ul aria-label={label} className="flex max-w-full flex-wrap items-center gap-1.5 text-xs">
      <li className="text-muted-foreground">{label}:</li>
      {files.map((file) => {
        const href = `/api/${base}/${file.id}/download${base === "attachments" ? "?download=1" : ""}`;
        // Uploaded images are re-encoded by the server, so they are safe to show.
        const thumbnail = base === "ai-chat-files" && isChatImageName(file.name);
        return (
          <li key={file.id} className="max-w-full">
            <a href={href} className="flex items-center gap-1 rounded-md border border-border px-2 py-0.5 hover:bg-muted">
              {thumbnail ? (
                // biome-ignore lint/performance/noImgElement: a private file behind a redirect, which next/image cannot fetch
                <img src={href} alt="" loading="lazy" className="my-1 size-16 shrink-0 rounded object-cover" />
              ) : (
                <FileText className="size-3 shrink-0" aria-hidden="true" />
              )}
              <span className="max-w-48 truncate">{file.name}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
