"use client";

import { Download, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { deleteAttachmentAction } from "@/app/actions/attachments";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/tickets/attachments";
import { Lightbox, type LightboxItem, toLightboxItem } from "@/components/tickets/lightbox";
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
import { UploadList, type UploadQueue, useUploadQueue } from "@/components/uploads/upload-queue";
import type { AttachmentView } from "@/lib/attachments/types";
import { formatDateTime } from "@/lib/format/date";

type ViewProps = {
  attachments: AttachmentView[];
  /** May add and remove files: can edit the meeting and it is not archived. Everyone else only reads and downloads. */
  editable: boolean;
  uploads: Pick<UploadQueue, "items" | "add" | "cancel" | "retry" | "remove">;
  /** Removes one file; resolves true when it is gone, so the confirm dialog can close. */
  onDelete: (attachmentId: string) => Promise<boolean>;
};

function toAttachment(view: AttachmentView, locale: string): Attachment {
  return {
    id: view.id,
    name: view.name,
    size: view.sizeBytes,
    kind: view.kind,
    uploadedBy: view.uploadedBy,
    uploadedAt: formatDateTime(view.createdAt, locale),
    previewUrl: view.previewUrl ?? view.downloadUrl,
    downloadUrl: view.downloadUrl,
    processingStatus: view.processingStatus,
  };
}

/**
 * The attachments card without any data access: the ticket attachment grid, rows and upload list
 * (progress, cancel, retry) with meeting wording. The showcase drives it with local state;
 * `MeetingAttachments` wires it to the upload queue and the server actions.
 */
export function MeetingAttachmentsView({ attachments, editable, uploads, onDelete }: ViewProps) {
  const t = useTranslations("meetings");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [deleteTarget, setDeleteTarget] = React.useState<Attachment | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [lightboxIndex, setLightboxIndex] = React.useState<number | null>(null);

  const list = attachments.map((view) => toAttachment(view, locale));
  const images = list.filter((attachment) => attachment.kind === "image");
  const files = list.filter((attachment) => attachment.kind !== "image");
  const lightboxItems: LightboxItem[] = images.map(toLightboxItem);

  const actions = (attachment: Attachment) => (
    <RowActionsMenu
      label={t("actionsFor", { name: attachment.name })}
      groups={[
        {
          items: [
            {
              label: t("attachmentDownload"),
              icon: Download,
              onSelect: () => attachment.downloadUrl && window.open(attachment.downloadUrl, "_blank", "noopener"),
            },
          ],
        },
        {
          items: [
            editable && {
              label: t("attachmentDelete"),
              icon: Trash2,
              destructive: true,
              disabled: deleting,
              onSelect: () => setDeleteTarget(attachment),
            },
          ],
        },
      ]}
    />
  );

  const openPreview = (attachment: Attachment) => {
    const index = lightboxItems.findIndex((item) => item.id === attachment.id);
    if (index >= 0) setLightboxIndex(index);
    else if (attachment.previewUrl) window.open(attachment.previewUrl, "_blank", "noopener");
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    if (!target || deleting) return;
    setDeleting(true);
    try {
      if (await onDelete(target.id)) setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section
      aria-label={t("attachments")}
      data-slot="meeting-attachments"
      className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3"
    >
      <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
        {t("attachments")} ({list.length})
      </h3>
      {editable ? <AttachmentDropzone onFiles={(picked) => uploads.add(picked)} /> : null}
      <UploadList items={uploads.items} onCancel={uploads.cancel} onRetry={uploads.retry} onRemove={uploads.remove} />
      {list.length === 0 && uploads.items.length === 0 ? <p className="text-sm text-muted-foreground">{t("noAttachments")}</p> : null}
      {images.length > 0 ? <AttachmentGrid attachments={images} onOpen={openPreview} renderActions={actions} /> : null}
      {files.length > 0 ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          {files.map((attachment) => (
            <AttachmentRow key={attachment.id} attachment={attachment} onOpen={openPreview} renderActions={actions} />
          ))}
        </div>
      ) : null}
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
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("deleteAttachmentTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("deleteAttachmentBody", { name: deleteTarget?.name ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{tc("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              aria-busy={deleting || undefined}
              onClick={(event) => {
                event.preventDefault();
                void confirmDelete();
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("attachmentDelete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

import { RowActionsMenu } from "./row-actions-menu";

type Props = { meetingId: string; attachments: AttachmentView[]; editable: boolean };

/** A meeting's files: uploads go through the shared queue, deletes through `deleteAttachmentAction`. */
export function MeetingAttachments({ meetingId, attachments, editable }: Props) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const uploads = useUploadQueue(editable ? { meetingId } : null);

  // A finished upload means the stored list is stale: refresh once per new file.
  const uploadedCount = uploads.done.length;
  const refreshRef = React.useRef(router.refresh);
  refreshRef.current = router.refresh;
  React.useEffect(() => {
    if (uploadedCount > 0) refreshRef.current();
  }, [uploadedCount]);

  const remove = async (attachmentId: string): Promise<boolean> => {
    try {
      const result = await deleteAttachmentAction({ attachmentId });
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      toast.success(t("attachmentDeleted"));
      router.refresh();
      return true;
    } catch {
      toast.error(t("saveFailed"));
      return false;
    }
  };

  return <MeetingAttachmentsView attachments={attachments} editable={editable} uploads={uploads} onDelete={remove} />;
}
