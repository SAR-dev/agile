"use client";

import { GitBranch, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Diagram chrome shared by the editor node view: the stored diagram rendered
 * as an <img> (never injected markup), an optional caption, and an Edit
 * button when an editing surface supplies `onEdit`. Promoted from the
 * /showcase wiki-demos mock.
 */
export function DiagramBlock({
  src,
  caption,
  onEdit,
  onDoubleClick,
  placeholderLabel,
  className,
}: {
  /** Attachment download URL, or null for the not-yet-saved placeholder. */
  src?: string | null;
  caption?: string;
  onEdit?: () => void;
  onDoubleClick?: () => void;
  placeholderLabel?: string;
  className?: string;
}) {
  const t = useTranslations("editor");
  const label = caption?.trim() ? caption : t("diagramCaptionDefault");
  return (
    <figure
      data-slot="diagram-block"
      onDoubleClick={onDoubleClick ? () => onDoubleClick() : undefined}
      className={cn("overflow-hidden rounded-lg border border-border bg-card", className)}
    >
      {src ? (
        // biome-ignore lint/performance/noImgElement: attachment downloads are served directly; next/image cannot proxy the authenticated route
        <img src={src} alt={label} loading="lazy" decoding="async" className="max-h-96 w-full bg-muted/30 object-contain" />
      ) : (
        <span className="flex h-32 w-full items-center justify-center bg-muted/40 px-4 text-center text-sm text-muted-foreground">
          {placeholderLabel ?? t("diagramPlaceholder")}
        </span>
      )}
      <figcaption className="flex items-center gap-2 px-3 py-2">
        <span className="flex size-6 items-center justify-center rounded-md bg-primary-subtle text-primary-strong">
          <GitBranch className="size-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{label}</span>
        {onEdit ? (
          <Button type="button" variant="secondary" size="sm" onClick={onEdit}>
            <Pencil className="size-4" aria-hidden="true" /> {t("diagramEdit")}
          </Button>
        ) : null}
      </figcaption>
    </figure>
  );
}
