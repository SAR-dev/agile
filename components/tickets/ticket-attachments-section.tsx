"use client";

import { Paperclip } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { deleteAttachmentAction } from "@/app/actions/attachments";
import { CollapsibleSection } from "@/components/disclosure/collapsible-section";
import { SummaryList } from "@/components/disclosure/summary-list";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/tickets/attachments";
import { Lightbox, type LightboxItem, toLightboxItem } from "@/components/tickets/lightbox";
import { useTicketRefresh } from "@/components/tickets/ticket-refresh";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { UploadList, type UploadQueue } from "@/components/uploads/upload-queue";
import type { AttachmentView } from "@/lib/attachments/types";
import { formatDateTime } from "@/lib/format/date";

export function TicketAttachmentsSection({
  attachments,
  uploads,
  viewerId,
  canModerate,
  canEdit = true,
  adding,
  onClose,
}: {
  attachments: AttachmentView[];
  uploads: UploadQueue;
  viewerId: string;
  canModerate: boolean;
  canEdit?: boolean;
  /** Set by a section with its own add button; leave out to keep the dropzone always visible. */
  adding?: boolean;
  onClose?: () => void;
}) {
  const t = useTranslations("tickets");
  const locale = useLocale();
  const refresh = useTicketRefresh();
  const [deleteTarget, setDeleteTarget] = useState<Attachment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const attachmentList: Attachment[] = attachments.map((view) => ({
    id: view.id,
    name: view.name,
    size: view.sizeBytes,
    kind: view.kind,
    uploadedBy: view.uploadedBy,
    uploadedAt: formatDateTime(view.createdAt, locale),
    previewUrl: view.previewUrl ?? view.downloadUrl,
    downloadUrl: view.downloadUrl,
    processingStatus: view.processingStatus,
  }));
  const lightboxItems: LightboxItem[] = attachmentList.filter((attachment) => attachment.kind === "image").map(toLightboxItem);

  const canDeleteAttachment = (attachment: Attachment) => attachment.uploadedBy.id === viewerId || canModerate;
  const openPreview = (attachment: Attachment) => {
    const index = lightboxItems.findIndex((item) => item.id === attachment.id);
    if (index >= 0) setLightboxIndex(index);
    else if (attachment.previewUrl) window.open(attachment.previewUrl, "_blank", "noopener");
  };
  const removeAttachment = async () => {
    const target = deleteTarget;
    if (!target || deleting) return;
    setDeleting(true);
    try {
      const result = await deleteAttachmentAction({ attachmentId: target.id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeleteTarget(null);
      toast.success(t("attachmentDeleted"));
      refresh();
    } finally {
      setDeleting(false);
    }
  };

  // The section header owns the title and count; the body always offers the dropzone, even when empty.
  return (
    <div className="flex flex-col gap-2">
      {canEdit && adding !== false ? (
        <div data-add-form className="flex flex-col gap-2">
          <AttachmentDropzone compact={adding !== undefined} onFiles={(files) => uploads.add(files)} />
          {onClose ? (
            <Button type="button" variant="ghost" size="sm" className="self-end" onClick={onClose}>
              {t("cancel")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <UploadList items={uploads.items} onCancel={uploads.cancel} onRetry={uploads.retry} onRemove={uploads.remove} />
      <SummaryList
        items={attachmentList}
        getKey={(attachment) => attachment.id}
        renderItems={(visible) => {
          const images = visible.filter((attachment) => attachment.kind === "image");
          const files = visible.filter((attachment) => attachment.kind !== "image");
          return (
            <div className="flex flex-col gap-2">
              {images.length > 0 ? (
                <AttachmentGrid
                  attachments={images}
                  onOpen={openPreview}
                  onDelete={(item) => setDeleteTarget(item)}
                  canDelete={(attachment) => canDeleteAttachment(attachment) && !deleting}
                />
              ) : null}
              {files.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-border bg-card">
                  {files.map((attachment) => (
                    <AttachmentRow
                      key={attachment.id}
                      attachment={attachment}
                      onOpen={openPreview}
                      onDownload={(item) => item.downloadUrl && window.open(item.downloadUrl, "_blank", "noopener")}
                      canDelete={canDeleteAttachment(attachment) && !deleting}
                      onDelete={(item) => setDeleteTarget(item)}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          );
        }}
      />
      {lightboxItems.length > 0 ? (
        <Lightbox
          items={lightboxItems}
          index={lightboxIndex ?? 0}
          onIndexChange={setLightboxIndex}
          open={lightboxIndex !== null}
          onOpenChange={(open) => !open && setLightboxIndex(null)}
        />
      ) : null}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && deleting) return;
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteAttachmentTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.kind === "image"
                ? t("deleteAttachmentImageBody", { name: deleteTarget.name })
                : t("deleteAttachmentBody", { name: deleteTarget?.name ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              aria-busy={deleting || undefined}
              onClick={(event) => {
                event.preventDefault();
                void removeAttachment();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The Attachments section header and body: count, upload state and the files. */
export function TicketAttachmentsCollapsible({
  attachments,
  uploads,
  viewerId,
  canModerate,
}: {
  attachments: AttachmentView[];
  uploads: UploadQueue;
  viewerId: string;
  canModerate: boolean;
}) {
  const t = useTranslations("tickets");
  const failed = uploads.items.filter((item) => item.status === "error").length;
  return (
    <CollapsibleSection
      icon={Paperclip}
      title={t("attachments")}
      count={attachments.length}
      meta={
        failed > 0 ? (
          <span className="text-destructive">{t("uploadsFailed", { count: failed })}</span>
        ) : uploads.uploading ? (
          t("uploadsPending")
        ) : undefined
      }
      hasValues={attachments.length > 0 || uploads.items.length > 0}
      openWhen={uploads.items.length > 0}
      addLabel={t("addAttachment")}
    >
      {(_open, adding, close) => (
        <TicketAttachmentsSection
          attachments={attachments}
          uploads={uploads}
          viewerId={viewerId}
          canModerate={canModerate}
          adding={adding}
          onClose={close}
        />
      )}
    </CollapsibleSection>
  );
}
