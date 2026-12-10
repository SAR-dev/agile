"use client";

import { ChevronLeft, ChevronRight, Download, FileText } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type LightboxItem = { id: string; name: string; kind: "image" | "file"; previewUrl?: string; size?: number };

type LightboxProps = {
  items: LightboxItem[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  index?: number;
  onIndexChange?: (index: number) => void;
  trigger?: React.ReactNode;
  onDownload?: (item: LightboxItem) => void;
  className?: string;
};

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/** Image and file preview with previous/next navigation. */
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

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent
        data-slot="lightbox"
        className={cn("sm:max-w-3xl", className)}
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") go(currentIndex - 1);
          if (event.key === "ArrowRight") go(currentIndex + 1);
        }}
      >
        <DialogHeader>
          <DialogTitle className="truncate text-base">{item?.name ?? t("preview")}</DialogTitle>
          <DialogDescription>
            {items.length ? t("ofTotal", { index: currentIndex + 1, total: items.length }) : t("noAttachments")}
            {item?.size ? ` · ${formatBytes(item.size)}` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="relative flex h-80 items-center justify-center rounded-lg border border-border bg-muted">
          {item?.kind === "image" && item.previewUrl ? (
            <Image
              src={item.previewUrl}
              alt={item.name}
              fill
              unoptimized
              sizes="(max-width: 768px) 100vw, 768px"
              className="rounded-lg object-contain"
            />
          ) : (
            <span className="flex size-14 items-center justify-center rounded-full bg-card text-muted-foreground">
              <FileText className="size-4" />
            </span>
          )}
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
          <Button type="button" disabled={!item} onClick={() => item && onDownload?.(item)}>
            <Download className="size-4" /> {t("download")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { Lightbox };
