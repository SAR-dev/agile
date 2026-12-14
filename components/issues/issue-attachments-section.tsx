"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { deleteAttachmentAction } from "@/app/actions/attachments";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/issues/attachments";
import { useIssueRefresh } from "@/components/issues/issue-refresh";
import { Lightbox, type LightboxItem } from "@/components/issues/lightbox";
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
import { EmptyState } from "@/components/ui/empty-state";
import { UploadList, type UploadQueue } from "@/components/uploads/upload-queue";
import type { AttachmentView } from "@/lib/attachments/types";
import { formatDateTime } from "@/lib/format/date";
import { cn } from "@/lib/utils";

export function IssueAttachmentsSection({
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
  const t = useTranslations("issues");
  const locale = useLocale();
  const refresh = useIssueRefresh();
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
  }));
  const lightboxItems: LightboxItem[] = attachmentList
    .filter((attachment) => attachment.kind === "image")
    .map((attachment) => ({
      id: attachment.id,
      name: attachment.name,
      kind: attachment.kind,
      previewUrl: attachment.downloadUrl ?? attachment.previewUrl,
      size: attachment.size,
    }));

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

  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">{t("attachments")}</h2>
      <AttachmentDropzone onFiles={(files) => uploads.add(files)} />
      <UploadList items={uploads.items} onCancel={uploads.cancel} onRetry={uploads.retry} onRemove={uploads.remove} />
      {attachmentList.length === 0 && uploads.items.length === 0 ? (
        <EmptyState title={t("noAttachmentsYet")} />
      ) : (
        <div className="flex flex-col gap-2">
          {lightboxItems.length > 0 ? (
            <AttachmentGrid
              attachments={attachmentList.filter((attachment) => attachment.kind === "image")}
              onOpen={openPreview}
              onDelete={(item) => setDeleteTarget(item)}
              canDelete={(attachment) => canDeleteAttachment(attachment) && !deleting}
            />
          ) : null}
          <div
            className={cn(
              "overflow-hidden rounded-lg border border-border bg-card",
              attachmentList.every((attachment) => attachment.kind === "image") && "hidden",
            )}
          >
            {attachmentList
              .filter((attachment) => attachment.kind !== "image")
              .map((attachment) => (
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
        </div>
      )}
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
    </section>
  );
}
