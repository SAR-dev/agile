"use client";

import { ImageOff, Pencil, PenTool } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Sketch chrome shared by the editor node view and the /showcase demos: the
 * saved drawing rendered as an <img> (never injected markup), an optional
 * caption, and an Edit button when an editing surface supplies `onEdit`. A
 * sketch that has not been saved yet shows a placeholder, and one whose image
 * cannot be loaded shows a message instead of a broken picture.
 */
export function SketchBlock({
  src,
  caption,
  onEdit,
  onDoubleClick,
  placeholderLabel,
  className,
}: {
  /** Attachment download URL of the saved SVG, or null for the not-yet-saved placeholder. */
  src?: string | null;
  caption?: string;
  onEdit?: () => void;
  onDoubleClick?: () => void;
  placeholderLabel?: string;
  className?: string;
}) {
  const t = useTranslations("editor");
  const label = caption?.trim() ? caption : t("sketchCaptionDefault");
  // Failure is remembered per source, so a re-saved sketch gets a fresh image without an effect.
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const failed = Boolean(src) && failedSrc === src;
  return (
    <figure
      data-slot="sketch-block"
      onDoubleClick={onDoubleClick ? () => onDoubleClick() : undefined}
      className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}
    >
      {src && !failed ? (
        // biome-ignore lint/performance/noImgElement: attachment downloads are served directly; next/image cannot proxy the authenticated route
        <img
          src={src}
          alt={label}
          loading="lazy"
          decoding="async"
          onError={() => setFailedSrc(src)}
          className="max-h-96 w-full bg-white object-contain"
        />
      ) : (
        <span
          data-slot={failed ? "sketch-failed" : "sketch-placeholder"}
          className="flex h-32 w-full flex-col items-center justify-center gap-2 bg-muted/40 px-4 text-center text-sm text-muted-foreground"
        >
          {failed ? <ImageOff className="size-6" aria-hidden="true" /> : null}
          {failed ? t("sketchImageFailed") : (placeholderLabel ?? t("sketchPlaceholder"))}
        </span>
      )}
      <figcaption className="flex items-center gap-2 px-3 py-2">
        <span className="flex size-6 items-center justify-center rounded-md bg-primary-subtle text-primary-strong">
          <PenTool className="size-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
        {onEdit ? (
          <Button type="button" variant="secondary" size="sm" onClick={onEdit}>
            <Pencil className="size-4" aria-hidden="true" /> {t("sketchEdit")}
          </Button>
        ) : null}
      </figcaption>
    </figure>
  );
}
