"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Lightbox, toLightboxItem } from "@/components/tickets/lightbox";
import type { FeedbackPhotoView } from "@/lib/feedback/photos";

/** Posted photos as thumbnails under the text; clicking one opens it full size. */
export function PhotoGrid({ photos }: { photos: FeedbackPhotoView[] }) {
  const t = useTranslations("feedback");
  const [open, setOpen] = React.useState<number | null>(null);
  if (photos.length === 0) return null;
  const items = photos.map((photo) =>
    toLightboxItem({ id: photo.id, name: photo.name, kind: "image", previewUrl: photo.thumbUrl, downloadUrl: photo.url }),
  );

  return (
    <>
      <ul aria-label={t("photos")} className="flex flex-wrap gap-2">
        {photos.map((photo, index) => (
          <li key={photo.id}>
            <button
              type="button"
              aria-label={t("viewPhoto", { name: photo.name })}
              onClick={() => setOpen(index)}
              className="relative block size-24 cursor-zoom-in overflow-hidden rounded-lg border border-border bg-muted focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              <Image src={photo.thumbUrl} alt="" fill unoptimized sizes="96px" className="object-cover" />
            </button>
          </li>
        ))}
      </ul>
      <Lightbox
        items={items}
        open={open !== null}
        onOpenChange={(next) => {
          if (!next) setOpen(null);
        }}
        index={open ?? 0}
        onIndexChange={setOpen}
      />
    </>
  );
}
