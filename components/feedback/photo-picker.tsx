"use client";

import { ImagePlus, X } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { FEEDBACK_PHOTO_MIME_TYPES } from "@/lib/feedback/schemas";
import { formatBytes } from "@/lib/format/bytes";
import type { PhotoLimits, usePhotoUploads } from "./use-photo-uploads";

/** "Add photo" plus the picked photos as thumbnails. Renders nothing when uploads are off. */
export function PhotoPicker({
  uploads,
  limits,
  disabled,
}: {
  uploads: ReturnType<typeof usePhotoUploads>;
  limits: PhotoLimits;
  disabled?: boolean;
}) {
  const t = useTranslations("feedback");
  const input = React.useRef<HTMLInputElement>(null);
  if (limits.maxFiles === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      {uploads.photos.length > 0 ? (
        <ul aria-label={t("photos")} className="flex flex-wrap gap-2">
          {uploads.photos.map((photo) => (
            <li key={photo.key} className="relative size-20 overflow-hidden rounded-lg border border-border bg-muted">
              {photo.thumbUrl ? (
                <Image src={photo.thumbUrl} alt={photo.name} fill unoptimized sizes="80px" className="object-cover" />
              ) : (
                <span className="flex size-full items-center justify-center" role="status">
                  <Spinner />
                  <span className="sr-only">{t("uploading", { name: photo.name })}</span>
                </span>
              )}
              <Button
                type="button"
                variant="secondary"
                size="icon-sm"
                aria-label={t("removePhoto", { name: photo.name })}
                disabled={disabled}
                onClick={() => uploads.remove(photo)}
                className="absolute top-1 right-1 size-6"
              >
                <X className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={input}
          type="file"
          multiple
          accept={FEEDBACK_PHOTO_MIME_TYPES.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            uploads.add([...(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={disabled || uploads.photos.length >= limits.maxFiles}
          onClick={() => input.current?.click()}
        >
          <ImagePlus className="size-4" />
          {t("addPhoto")}
        </Button>
        <span className="text-xs text-muted-foreground">
          {t("photosHint", { size: formatBytes(limits.maxBytes), count: uploads.photos.length, max: limits.maxFiles })}
        </span>
      </div>
    </div>
  );
}
