"use client";

import { ChevronLeft, ChevronRight, Download, FileText, ImageOff } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { forceDownloadUrl } from "@/lib/attachments/urls";
import { formatBytes } from "@/lib/format/bytes";
import { cn } from "@/lib/utils";

export type LightboxItem = {
  id: string;
  name: string;
  kind: "image" | "file";
  /** Full-size image shown on the stage. */
  previewUrl?: string;
  /** Small thumbnail shown instantly while the full-size image is still loading. */
  thumbUrl?: string;
  /** Forced-download URL of the stored (full-size) file, used by the download button. */
  downloadUrl?: string;
  size?: number;
};

/**
 * Build a lightbox item from any attachment-like object: the stage shows the stored
 * full-size file (`downloadUrl`), the thumbnail (`previewUrl`) paints first, and the
 * button downloads the stored file with a forced `attachment` disposition.
 */
export function toLightboxItem(file: {
  id: string;
  name: string;
  kind: "image" | "file";
  size?: number;
  previewUrl?: string;
  downloadUrl?: string;
}): LightboxItem {
  return {
    id: file.id,
    name: file.name,
    kind: file.kind,
    size: file.size,
    previewUrl: file.downloadUrl ?? file.previewUrl,
    thumbUrl: file.previewUrl,
    downloadUrl: file.downloadUrl ? forceDownloadUrl(file.downloadUrl) : undefined,
  };
}

type LightboxProps = {
  items: LightboxItem[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  index?: number;
  onIndexChange?: (index: number) => void;
  trigger?: React.ReactNode;
  /** Overrides the default link to `item.downloadUrl` (demos, custom handlers). */
  onDownload?: (item: LightboxItem) => void;
  className?: string;
};

/**
 * Stage for one image: the thumbnail paints immediately, the full-size image
 * fades in over it once loaded, and a failed load falls back to an icon.
 * Mounted with `key={item.id}` so state resets when the item changes.
 */
function LightboxStage({ item }: { item: LightboxItem }) {
  const t = useTranslations("issues");
  const [loaded, setLoaded] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const showThumb = Boolean(item.thumbUrl) && item.thumbUrl !== item.previewUrl;

  if (!item.previewUrl || failed) {
    return (
      <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
        <span className="flex size-14 items-center justify-center rounded-full bg-card">
          {item.kind === "image" ? <ImageOff className="size-4" /> : <FileText className="size-4" />}
        </span>
        {item.kind === "image" ? <span>{t("previewUnavailable")}</span> : null}
      </div>
    );
  }
  return (
    <>
      {!loaded && !showThumb ? <div aria-hidden="true" className="absolute inset-0 animate-pulse rounded-lg bg-accent" /> : null}
      {showThumb && item.thumbUrl ? (
        <Image src={item.thumbUrl} alt="" aria-hidden="true" fill unoptimized sizes="160px" className="rounded-lg object-contain" />
      ) : null}
      <Image
        src={item.previewUrl}
        alt={item.name}
        fill
        unoptimized
        sizes="(max-width: 1024px) 100vw, 896px"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={cn("rounded-lg object-contain transition-opacity duration-200", loaded ? "opacity-100" : "opacity-0")}
      />
    </>
  );
}

/** Image and file preview with previous/next navigation and a "download original" action. */
function Lightbox({ items, open, onOpenChange, index, onIndexChange, trigger, onDownload, className }: LightboxProps) {
  const t = useTranslations("issues");
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [internalIndex, setInternalIndex] = React.useState(0);
  const isOpen = open ?? internalOpen;
  const currentIndex = Math.min(Math.max(index ?? internalIndex, 0), Math.max(items.length - 1, 0));
  const item = items[currentIndex];
  const changeOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
  };
  const go = (next: number) => {
    const clamped = Math.min(Math.max(next, 0), items.length - 1);
    setInternalIndex(clamped);
    onIndexChange?.(clamped);
  };

  // Warm the cache for the neighbouring images so previous/next feels instant.
  const previousUrl = items[currentIndex - 1]?.previewUrl;
  const nextUrl = items[currentIndex + 1]?.previewUrl;
  React.useEffect(() => {
    if (!isOpen) return;
    for (const url of [previousUrl, nextUrl]) {
      if (url) new window.Image().src = url;
    }
  }, [isOpen, previousUrl, nextUrl]);

  const isImage = item?.kind === "image";
  const downloadLabel = isImage ? t("downloadOriginal") : t("download");
  const downloadHref = item?.downloadUrl;

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent
        data-slot="lightbox"
        className={cn("sm:max-w-4xl", className)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" && currentIndex > 0) {
            event.preventDefault();
            go(currentIndex - 1);
          }
          if (event.key === "ArrowRight" && currentIndex < items.length - 1) {
            event.preventDefault();
            go(currentIndex + 1);
          }
        }}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="truncate text-base">{item?.name ?? t("preview")}</DialogTitle>
          <DialogDescription aria-live="polite">
            {items.length ? t("ofTotal", { index: currentIndex + 1, total: items.length }) : t("noAttachments")}
            {item?.size ? ` · ${formatBytes(item.size)}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="relative flex h-[min(60dvh,32rem)] items-center justify-center rounded-lg border border-border bg-muted">
          {item ? <LightboxStage key={item.id} item={item} /> : null}
          {items.length > 1 ? (
            <>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label={t("previousAttachment")}
                disabled={currentIndex === 0}
                onClick={() => go(currentIndex - 1)}
                className="absolute left-2"
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="icon"
                aria-label={t("nextAttachment")}
                disabled={currentIndex === items.length - 1}
                onClick={() => go(currentIndex + 1)}
                className="absolute right-2"
              >
                <ChevronRight className="size-4" />
              </Button>
            </>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => changeOpen(false)}>
            {t("close")}
          </Button>
          {item && !onDownload && downloadHref ? (
            <Button asChild>
              <a href={downloadHref} download={item.name}>
                <Download className="size-4" /> {downloadLabel}
              </a>
            </Button>
          ) : (
            <Button type="button" disabled={!item || (!onDownload && !downloadHref)} onClick={() => item && onDownload?.(item)}>
              <Download className="size-4" /> {downloadLabel}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { Lightbox };
