"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { cancelFeedbackPhotoAction, confirmFeedbackPhotoAction, requestFeedbackPhotoAction } from "@/app/actions/feedback";
import { FEEDBACK_PHOTO_MIME_TYPES } from "@/lib/feedback/schemas";
import { formatBytes } from "@/lib/format/bytes";

export type PhotoLimits = { maxFiles: number; maxBytes: number };
export type PickedPhoto = { key: string; name: string; id?: string; thumbUrl?: string };

const discard = (id: string) => void cancelFeedbackPhotoAction({ photoId: id }).catch(() => undefined);

/**
 * The photos of one unsent post or reply: each is uploaded as soon as it is
 * picked. `cancel` deletes them; `release` forgets them once they are posted.
 * Anything left behind (a closed tab) is removed by the cleanup job.
 */
export function usePhotoUploads({ maxFiles, maxBytes }: PhotoLimits) {
  const t = useTranslations("feedback");
  const [photos, setPhotos] = React.useState<PickedPhoto[]>([]);
  // Keys the user still wants; an upload that finishes after removal is deleted.
  const wanted = React.useRef(new Set<string>());

  const drop = React.useCallback((key: string) => {
    wanted.current.delete(key);
    setPhotos((list) => list.filter((photo) => photo.key !== key));
  }, []);

  const upload = async (key: string, file: File) => {
    let id: string | undefined;
    try {
      const request = await requestFeedbackPhotoAction({ filename: file.name, sizeBytes: file.size, mimeType: file.type });
      if (!request.ok) throw new Error(request.error.message);
      id = request.data.photoId;
      const put = await fetch(request.data.uploadUrl, {
        method: request.data.method,
        headers: { "Content-Type": request.data.contentType },
        body: file,
      });
      if (!put.ok) throw new Error(t("uploadFailed", { name: file.name }));
      const confirmed = await confirmFeedbackPhotoAction({ photoId: id });
      if (!confirmed.ok) throw new Error(confirmed.error.message);
      if (!wanted.current.has(key)) return discard(id);
      const { thumbUrl } = confirmed.data;
      setPhotos((list) => list.map((photo) => (photo.key === key ? { ...photo, id, thumbUrl } : photo)));
    } catch (error) {
      if (id) discard(id);
      drop(key);
      // A network failure has no useful message of its own.
      toast.error(error instanceof Error && !(error instanceof TypeError) ? error.message : t("uploadFailed", { name: file.name }));
    }
  };

  const add = (files: File[]) => {
    let room = maxFiles - wanted.current.size;
    for (const file of files) {
      if (!(FEEDBACK_PHOTO_MIME_TYPES as readonly string[]).includes(file.type)) {
        toast.error(t("wrongType", { name: file.name }));
      } else if (file.size > maxBytes) {
        toast.error(t("tooBig", { name: file.name, size: formatBytes(maxBytes) }));
      } else if (room <= 0) {
        toast.error(t("tooMany", { max: maxFiles }));
        return;
      } else {
        room -= 1;
        const key = crypto.randomUUID();
        wanted.current.add(key);
        setPhotos((list) => [...list, { key, name: file.name }]);
        void upload(key, file);
      }
    }
  };

  const remove = (photo: PickedPhoto) => {
    drop(photo.key);
    if (photo.id) discard(photo.id);
  };

  const release = () => {
    wanted.current.clear();
    setPhotos([]);
  };

  const cancel = () => {
    for (const photo of photos) if (photo.id) discard(photo.id);
    release();
  };

  return {
    photos,
    add,
    remove,
    release,
    cancel,
    uploading: photos.some((photo) => !photo.id),
    ids: photos.flatMap((photo) => (photo.id ? [photo.id] : [])),
  };
}
