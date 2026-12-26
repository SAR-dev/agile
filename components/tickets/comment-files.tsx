"use client";

import { FileImage, FileText } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CHIP } from "@/components/comments/comment-reactions";
import { Lightbox, toLightboxItem } from "@/components/tickets/lightbox";
import { ProcessingStatus } from "@/components/uploads/processing-status";
import type { CommentAttachment } from "@/lib/comments/types";
import { cn } from "@/lib/utils";

/**
 * File chips under a comment. Images open in a lightbox (arrows move between this
 * comment's images, "Download original" saves the stored file); other files download.
 */
export function CommentFiles({ files, className }: { files: CommentAttachment[]; className?: string }) {
  const t = useTranslations("tickets");
  const [openIndex, setOpenIndex] = React.useState<number | null>(null);
  const images = files.filter((file) => file.kind === "image");
  const items = images.map(toLightboxItem);
  return (
    <div data-slot="comment-attachments" className={cn("flex flex-wrap gap-1.5", className)}>
      {files.map((file) =>
        file.processingStatus ? (
          <span key={file.id} className="flex min-w-0 items-center gap-1.5">
            <a href={file.downloadUrl} className={CHIP}>
              <FileText className="size-3.5 shrink-0" />
              <span className="truncate">{file.name}</span>
            </a>
            <ProcessingStatus status={file.processingStatus} />
          </span>
        ) : file.kind === "image" ? (
          <button
            key={file.id}
            type="button"
            aria-label={t("previewNamed", { name: file.name })}
            onClick={() => setOpenIndex(Math.max(images.indexOf(file), 0))}
            className={CHIP}
          >
            {file.previewUrl ? (
              <Image src={file.previewUrl} alt="" width={28} height={28} unoptimized className="size-7 shrink-0 rounded-md object-cover" />
            ) : (
              <FileImage className="size-3.5 shrink-0" />
            )}
            <span className="truncate">{file.name}</span>
          </button>
        ) : (
          <a key={file.id} href={file.downloadUrl} className={CHIP}>
            <FileText className="size-3.5 shrink-0" />
            <span className="truncate">{file.name}</span>
          </a>
        ),
      )}
      {items.length > 0 ? (
        <Lightbox
          items={items}
          index={openIndex ?? 0}
          onIndexChange={setOpenIndex}
          open={openIndex !== null}
          onOpenChange={(open) => !open && setOpenIndex(null)}
        />
      ) : null}
    </div>
  );
}
