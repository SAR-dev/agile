"use client";

import { Download, FileText, Image as ImageIcon, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { SummaryList } from "@/components/disclosure/summary-list";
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

/** Files on a page: the add control and the list. The section header owns the title and count. */
export function PageAttachments({
  attachments,
  canEdit,
  uploading,
  onRequestAdd,
}: {
  attachments: PageAttachment[];
  canEdit: boolean;
  uploading: boolean;
  /** Opens the page's file picker (the one hidden input lives in the page view). */
  onRequestAdd: () => void;
}) {
  const t = useTranslations("wikiPage");
  const ti = useTranslations("issues");

  return (
    <div className="flex flex-col gap-2">
      {canEdit ? (
        <Button
          size="sm"
          variant="secondary"
          className="w-fit"
          disabled={uploading}
          aria-busy={uploading || undefined}
          onClick={onRequestAdd}
        >
          <Plus className="size-4" /> {uploading ? t("uploading") : t("addAttachment")}
        </Button>
      ) : null}
      {attachments.length > 0 ? (
        <SummaryList
          items={attachments}
          getKey={(file) => file.id}
          className="rounded-lg border border-border bg-card p-1.5"
          renderItem={(file) => (
            <div className="flex min-h-9 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent">
              <AttachmentIcon kind={file.kind} />
              <span className="min-w-0 flex-1 truncate font-medium">{file.name}</span>
              <ProcessingStatus status={file.processingStatus} />
              <span className="text-xs whitespace-nowrap text-muted-foreground max-sm:hidden">{formatBytes(file.sizeBytes)}</span>
              <UserAvatar id={file.uploaderId} name={file.uploader} src={file.uploaderAvatarUrl} className="size-5 max-sm:hidden" />
              <a
                href={file.downloadUrl}
                aria-label={ti("downloadNamed", { name: file.name })}
                title={ti("downloadNamed", { name: file.name })}
                className="flex size-8 items-center justify-center rounded-md transition-colors hover:bg-accent pointer-coarse:size-11"
              >
                <Download className="size-4" />
              </a>
            </div>
          )}
        />
      ) : null}
    </div>
  );
}
