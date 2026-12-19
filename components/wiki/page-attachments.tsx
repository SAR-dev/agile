"use client";

import { Download, FileText, Image as ImageIcon, Paperclip, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ProcessingStatus } from "@/components/uploads/processing-status";
import type { AttachmentView } from "@/lib/attachments/types";
import { formatBytes } from "@/lib/format/bytes";

export type PageAttachment = {
  id: string;
  name: string;
  sizeBytes: number;
  kind: "image" | "file";
  downloadUrl: string;
  uploader: string;
  uploaderId: string;
  uploaderAvatarUrl?: string | null;
  processingStatus?: AttachmentView["processingStatus"];
};

function AttachmentIcon({ kind }: { kind: PageAttachment["kind"] }) {
  const Icon = kind === "image" ? ImageIcon : FileText;
  return <Icon className="size-4 text-muted-foreground" />;
}

export function PageAttachments({
  attachments,
  canEdit,
  uploading,
  onAddFile,
}: {
  attachments: PageAttachment[];
  canEdit: boolean;
  uploading: boolean;
  onAddFile: (file: File) => void;
}) {
  const t = useTranslations("wikiPage");
  const ti = useTranslations("issues");
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const addButton = canEdit ? (
    <Button size="sm" variant="ghost" disabled={uploading} aria-busy={uploading || undefined} onClick={() => fileInputRef.current?.click()}>
      <Plus className="size-4" /> {uploading ? t("uploading") : t("addAttachment")}
    </Button>
  ) : null;

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      className="hidden"
      onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) onAddFile(file);
        event.target.value = "";
      }}
    />
  );

  // Empty: one line, so the page does not grow a box that says nothing. It expands once a file exists.
  if (attachments.length === 0) {
    return (
      <div className="flex h-8 items-center gap-2 text-sm text-muted-foreground">
        <Paperclip aria-hidden="true" className="size-4" />
        <h2 className="font-medium text-foreground">{ti("attachments")}</h2>
        <span className="min-w-0 flex-1 truncate">{ti("noAttachmentsYet")}</span>
        {addButton ? <span className="shrink-0">{addButton}</span> : null}
        {fileInput}
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-base font-semibold">
          <Paperclip className="size-4" /> {ti("attachments")}
        </h2>
        {addButton}
      </div>
      {fileInput}
      <ul className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2">
        {attachments.map((file) => (
          <li key={file.id} className="flex h-8 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
            <AttachmentIcon kind={file.kind} />
            <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
            <ProcessingStatus status={file.processingStatus} />
            <span className="text-xs text-muted-foreground">{formatBytes(file.sizeBytes)}</span>
            <UserAvatar id={file.uploaderId} name={file.uploader} src={file.uploaderAvatarUrl} className="size-5" />
            <a
              href={file.downloadUrl}
              aria-label={ti("downloadNamed", { name: file.name })}
              className="flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent"
            >
              <Download className="size-4" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
