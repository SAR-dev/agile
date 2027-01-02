"use client";

import { Download, FileImage, FileText, Trash2, UploadCloud } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import * as React from "react";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ProcessingStatus } from "@/components/uploads/processing-status";
import type { AttachmentView } from "@/lib/attachments/types";
import { formatBytes } from "@/lib/format/bytes";
import { cn } from "@/lib/utils";
import type { TicketPerson } from "./pickers/types";

export type Attachment = {
  id: string;
  name: string;
  size: number;
  kind: "image" | "file";
  uploadedBy: TicketPerson;
  uploadedAt: string;
  previewUrl?: string;
  /** Full-original URL (lightbox/downloads); previewUrl may be a thumbnail. */
  downloadUrl?: string;
  processingStatus?: AttachmentView["processingStatus"];
};

type DropzoneProps = {
  onFiles?: (files: File[]) => void;
  className?: string;
};

/** Dashed upload target. The label opens a real file input. */
function AttachmentDropzone({ onFiles, className, compact }: DropzoneProps & { compact?: boolean }) {
  const t = useTranslations("tickets");
  const inputId = React.useId();
  const [dragging, setDragging] = React.useState(false);
  return (
    <label
      htmlFor={inputId}
      data-slot="attachment-dropzone"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const files = Array.from(event.dataTransfer.files);
        if (files.length) onFiles?.(files);
      }}
      className={cn(
        "flex cursor-pointer items-center rounded-lg border border-dashed text-center outline-none transition-colors focus-within:ring-2 focus-within:ring-ring/30",
        compact ? "min-h-12 flex-wrap justify-center gap-x-2 px-3 py-1" : "flex-col gap-1 p-5",
        dragging ? "border-primary bg-primary-subtle" : "border-border-strong bg-muted hover:bg-accent",
        className,
      )}
    >
      <UploadCloud className="size-4 text-muted-foreground" />
      <span className="text-sm font-medium">{t("dropFiles")}</span>
      <span className="text-xs text-muted-foreground">{t("uploadHint")}</span>
      <input
        id={inputId}
        type="file"
        multiple
        className="sr-only"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (files.length) onFiles?.(files);
        }}
      />
    </label>
  );
}

type GridProps = {
  attachments: Attachment[];
  onOpen?: (attachment: Attachment) => void;
  onDelete?: (attachment: Attachment) => void;
  /** Same permission rule as the file rows; omit to allow deleting every tile. */
  canDelete?: (attachment: Attachment) => boolean;
  /** Replaces the delete button of each tile. */
  renderActions?: (attachment: Attachment) => React.ReactNode;
  className?: string;
};

/**
 * Thumbnail grid for image attachments. Each tile is a div holding two sibling
 * buttons (preview and delete); buttons are never nested.
 */
function AttachmentGrid({ attachments, onOpen, onDelete, canDelete, renderActions, className }: GridProps) {
  const t = useTranslations("tickets");
  return (
    <div data-slot="attachment-grid" className={cn("grid grid-cols-2 gap-2 sm:grid-cols-4", className)}>
      {attachments.map((attachment) => {
        const Icon = attachment.kind === "image" ? FileImage : FileText;
        const deletable = Boolean(onDelete) && (canDelete ? canDelete(attachment) : true);
        return (
          <div
            key={attachment.id}
            data-slot="attachment-tile"
            className="group relative flex min-w-0 flex-col rounded-lg border border-border bg-card hover:border-border-strong"
          >
            <button
              type="button"
              onClick={() => onOpen?.(attachment)}
              className="flex min-w-0 flex-col gap-1 rounded-lg p-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            >
              {/* sr-only prefix keeps the descriptive name while the visible text stays part of the content-derived name. */}
              <span className="sr-only">{t("previewNamed", { name: attachment.name })}</span>
              <span className="relative flex h-20 items-center justify-center overflow-hidden rounded-md bg-muted">
                {attachment.previewUrl ? (
                  <Image src={attachment.previewUrl} alt="" fill unoptimized sizes="160px" className="object-cover" />
                ) : (
                  <Icon className="size-4 text-muted-foreground" />
                )}
              </span>
              <span className="truncate px-1 text-xs">{attachment.name}</span>
              <span className="px-1 text-[11px] text-muted-foreground">{formatBytes(attachment.size)}</span>
            </button>
            {renderActions ? (
              <span className="absolute top-2 right-2 rounded-md bg-card">{renderActions(attachment)}</span>
            ) : deletable ? (
              // Always visible (touch screens have no hover) and reachable by keyboard.
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label={t("deleteNamed", { name: attachment.name })}
                onClick={() => onDelete?.(attachment)}
                className="absolute top-2 right-2 size-7 text-destructive"
              >
                <Trash2 className="size-4" />
              </Button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

type RowProps = {
  attachment: Attachment;
  onOpen?: (attachment: Attachment) => void;
  onDownload?: (attachment: Attachment) => void;
  onDelete?: (attachment: Attachment) => void;
  canDelete?: boolean;
  /** Replaces the download and delete buttons. */
  renderActions?: (attachment: Attachment) => React.ReactNode;
  className?: string;
};

/** File row with size, uploader and actions. */
function AttachmentRow({ attachment, onOpen, onDownload, onDelete, canDelete = true, renderActions, className }: RowProps) {
  const t = useTranslations("tickets");
  const Icon = attachment.kind === "image" ? FileImage : FileText;
  return (
    <div data-slot="attachment-row" className={cn("flex h-10 items-center gap-2 border-b border-border last:border-b-0", className)}>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <button
        type="button"
        onClick={() => onOpen?.(attachment)}
        className="min-w-0 flex-1 truncate text-left text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        {attachment.name}
      </button>
      <ProcessingStatus status={attachment.processingStatus} />
      <span className="font-mono text-xs text-muted-foreground">{formatBytes(attachment.size)}</span>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <PersonLink id={attachment.uploadedBy.id} className="inline-flex min-w-0 items-center gap-2">
          <UserAvatar
            id={attachment.uploadedBy.id}
            name={attachment.uploadedBy.name}
            src={attachment.uploadedBy.avatarUrl}
            className="size-5"
          />
          <span className="hidden truncate sm:inline">{attachment.uploadedBy.name}</span>
        </PersonLink>
        <span>{attachment.uploadedAt}</span>
      </span>
      {renderActions ? (
        renderActions(attachment)
      ) : (
        <>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={t("downloadNamed", { name: attachment.name })}
            onClick={() => onDownload?.(attachment)}
          >
            <Download className="size-4" />
          </Button>
          {canDelete ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("deleteNamed", { name: attachment.name })}
              onClick={() => onDelete?.(attachment)}
              className="text-destructive"
            >
              <Trash2 className="size-4" />
            </Button>
          ) : null}
        </>
      )}
    </div>
  );
}

export { AttachmentDropzone, AttachmentGrid, AttachmentRow };
