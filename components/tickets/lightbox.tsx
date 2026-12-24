"use client";

import { ChevronLeft, ChevronRight, Download, FileText, ImageOff, X, ZoomIn, ZoomOut } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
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
  /** True when the stored file is a server-processed copy, not the uploaded original. */
  processed?: boolean;
  uploadedByName?: string;
  uploadedAt?: string;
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
  processed?: boolean;
  previewUrl?: string;
  downloadUrl?: string;
  uploadedBy?: { name: string };
  uploadedByName?: string;
  uploadedAt?: string;
}): LightboxItem {
  return {
    id: file.id,
    name: file.name,
    kind: file.kind,
    size: file.size,
    previewUrl: file.downloadUrl ?? file.previewUrl,
    thumbUrl: file.previewUrl,
    downloadUrl: file.downloadUrl ? forceDownloadUrl(file.downloadUrl) : undefined,
    processed: file.processed,
    uploadedByName: file.uploadedByName ?? file.uploadedBy?.name,
    uploadedAt: file.uploadedAt,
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

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 5;

function clampZoom(value: number): number {
  return Math.min(Math.max(value, MIN_ZOOM), MAX_ZOOM);
}

/**
 * Stage for one image: the thumbnail paints immediately, the full-size image
 * fades in over it once loaded, and a failed load falls back to an icon.
 * Owns zoom/pan state; remounted per item via key upstream.
 */
function LightboxStage({ item, onImageClick }: { item: LightboxItem; onImageClick?: () => void }) {
  const t = useTranslations("tickets");
  const [loaded, setLoaded] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const showThumb = Boolean(item.thumbUrl) && item.thumbUrl !== item.previewUrl;

  if (!item.previewUrl || failed) {
    return (
      <div className="flex flex-col items-center gap-2 text-sm text-lightbox-foreground/70">
        <span className="flex size-14 items-center justify-center rounded-full bg-lightbox-foreground/10">
          {item.kind === "image" ? <ImageOff className="size-4" /> : <FileText className="size-4" />}
        </span>
        {item.kind === "image" ? <span>{t("previewUnavailable")}</span> : null}
      </div>
    );
  }
  return (
    <>
      {!loaded && !showThumb ? <div aria-hidden="true" className="absolute inset-0 animate-pulse bg-lightbox-foreground/10" /> : null}
      {showThumb && item.thumbUrl ? (
        <Image src={item.thumbUrl} alt="" aria-hidden="true" fill unoptimized sizes="160px" className="object-contain" />
      ) : null}
      <Image
        src={item.previewUrl}
        alt={item.name}
        fill
        unoptimized
        sizes="100vw"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        onClick={onImageClick}
        className={cn("object-contain transition-opacity duration-200", loaded ? "opacity-100" : "opacity-0")}
      />
    </>
  );
}

/**
 * Full-viewport image lightbox (dark, token-based backdrop): fit/zoom/pan stage,
 * top bar with file name and counter, side arrows, and a download-original action.
 * Keyboard: Esc closes (Dialog), ←/→ navigate, +/- zoom, 0 fits.
 */
function Lightbox({ items, open, onOpenChange, index, onIndexChange, trigger, onDownload, className }: LightboxProps) {
  const t = useTranslations("tickets");
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [internalIndex, setInternalIndex] = React.useState(0);
  const [zoom, setZoom] = React.useState(1);
  const [pan, setPan] = React.useState({ x: 0, y: 0 });
  const panStartRef = React.useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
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

  // Zoom/pan reset whenever the shown item (or openness) changes.
  const [prevViewKey, setPrevViewKey] = React.useState(`${currentIndex}|${isOpen}`);
  const viewKey = `${currentIndex}|${isOpen}`;
  if (viewKey !== prevViewKey) {
    setPrevViewKey(viewKey);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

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
  const downloadLabel = isImage && !item?.processed ? t("downloadOriginal") : t("download");
  const downloadHref = item?.downloadUrl;
  const zoomed = zoom > 1;

  const onStagePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    panStartRef.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onStagePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = panStartRef.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) start.moved = true;
    setPan({ x: start.panX + dx, y: start.panY + dy });
  };
  const onStagePointerUp = () => {
    // Keep the drag record until the next pointerdown: the click that
    // follows pointerup must know whether this was a pan or a plain click.
  };
  const toggleZoomFromImage = () => {
    if (panStartRef.current?.moved) return;
    if (zoomed) {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else {
      setZoom(2);
    }
  };

  const darkButton = "text-lightbox-foreground hover:bg-lightbox-foreground/10 hover:text-lightbox-foreground";

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent
        data-slot="lightbox"
        className={cn(
          "flex h-dvh max-h-none w-full max-w-none flex-col gap-0 overflow-hidden rounded-none border-0 bg-lightbox p-0 text-lightbox-foreground shadow-none sm:max-w-none",
          className,
        )}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" && currentIndex > 0) {
            event.preventDefault();
            go(currentIndex - 1);
          } else if (event.key === "ArrowRight" && currentIndex < items.length - 1) {
            event.preventDefault();
            go(currentIndex + 1);
          } else if (event.key === "+" || event.key === "=") {
            setZoom((value) => clampZoom(value + 0.25));
          } else if (event.key === "-" || event.key === "_") {
            setZoom((value) => clampZoom(value - 0.25));
          } else if (event.key === "0") {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }
        }}
      >
        <div className="flex items-center gap-2 px-4 py-3 pr-14">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base text-lightbox-foreground">{item?.name ?? t("preview")}</DialogTitle>
            <DialogDescription aria-live="polite" className="truncate text-lightbox-foreground/70">
              {items.length ? t("ofTotal", { index: currentIndex + 1, total: items.length }) : t("noAttachments")}
              {item?.size ? ` · ${formatBytes(item.size)}` : ""}
              {item?.uploadedByName ? ` · ${item.uploadedByName}` : ""}
              {item?.uploadedAt ? ` · ${item.uploadedAt}` : ""}
            </DialogDescription>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("zoomOut")}
              disabled={!isImage || zoom <= MIN_ZOOM}
              className={darkButton}
              onClick={() => setZoom((value) => clampZoom(value - 0.25))}
            >
              <ZoomOut className="size-4" />
            </Button>
            <button
              type="button"
              aria-label={t("fitToScreen")}
              title={t("fitToScreen")}
              disabled={!isImage}
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="min-w-12 rounded-md px-1 py-1 text-center font-mono text-xs text-lightbox-foreground/80 outline-none hover:bg-lightbox-foreground/10 focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
            >
              {Math.round(zoom * 100)}%
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("zoomIn")}
              disabled={!isImage || zoom >= MAX_ZOOM}
              className={darkButton}
              onClick={() => setZoom((value) => clampZoom(value + 0.25))}
            >
              <ZoomIn className="size-4" />
            </Button>
          </div>
        </div>

        <div
          className={cn(
            "relative min-h-0 flex-1 overflow-hidden",
            zoomed ? "cursor-grab active:cursor-grabbing" : isImage && "cursor-zoom-in",
          )}
          onPointerDown={onStagePointerDown}
          onPointerMove={onStagePointerMove}
          onPointerUp={onStagePointerUp}
          onPointerCancel={onStagePointerUp}
        >
          <div
            className="absolute inset-0"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, touchAction: zoomed ? "none" : "auto" }}
          >
            {item ? <LightboxStage key={item.id} item={item} onImageClick={isImage ? toggleZoomFromImage : undefined} /> : null}
          </div>
          {items.length > 1 ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("previousAttachment")}
                disabled={currentIndex === 0}
                onClick={() => go(currentIndex - 1)}
                className={cn("absolute top-1/2 left-2 z-10 -translate-y-1/2 bg-lightbox-foreground/10", darkButton)}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t("nextAttachment")}
                disabled={currentIndex === items.length - 1}
                onClick={() => go(currentIndex + 1)}
                className={cn("absolute top-1/2 right-2 z-10 -translate-y-1/2 bg-lightbox-foreground/10", darkButton)}
              >
                <ChevronRight className="size-4" />
              </Button>
            </>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 px-4 py-3">
          <Button type="button" variant="ghost" className={darkButton} onClick={() => changeOpen(false)}>
            <X className="size-4" /> {t("close")}
          </Button>
          {item && !onDownload && downloadHref ? (
            <Button asChild className="bg-lightbox-foreground text-lightbox hover:bg-lightbox-foreground/90">
              <a href={downloadHref} download={item.name}>
                <Download className="size-4" /> {downloadLabel}
              </a>
            </Button>
          ) : (
            <Button
              type="button"
              disabled={!item || (!onDownload && !downloadHref)}
              className="bg-lightbox-foreground text-lightbox hover:bg-lightbox-foreground/90"
              onClick={() => item && onDownload?.(item)}
            >
              <Download className="size-4" /> {downloadLabel}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export { Lightbox };
