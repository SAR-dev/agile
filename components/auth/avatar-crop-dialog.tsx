"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { AVATAR_OUTPUT_SIZE } from "@/lib/profile/avatar";
import { cn } from "@/lib/utils";

const MASK = 256;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

/**
 * Square crop inside a round mask: drag to pan, slide to zoom, with a live
 * preview. Confirming exports the visible square at `AVATAR_OUTPUT_SIZE` as a
 * PNG file, so the server only ever stores one shape.
 */
function AvatarCropDialog({
  file,
  onCancel,
  onConfirm,
  onError,
}: {
  file: File;
  onCancel: () => void;
  onConfirm: (cropped: File) => void;
  onError: () => void;
}) {
  const t = useTranslations("account");
  const [url, setUrl] = React.useState(() => URL.createObjectURL(file));
  const [natural, setNatural] = React.useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = React.useState(MIN_ZOOM);
  const [offset, setOffset] = React.useState({ x: 0, y: 0 });
  const drag = React.useRef<{ x: number; y: number } | null>(null);
  const imgRef = React.useRef<HTMLImageElement>(null);

  React.useEffect(() => {
    setUrl(URL.createObjectURL(file));
    setNatural(null);
    setZoom(MIN_ZOOM);
    setOffset({ x: 0, y: 0 });
  }, [file]);

  React.useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const baseScale = natural ? Math.max(MASK / natural.width, MASK / natural.height) : 0;
  const scale = baseScale * zoom;
  const rendered = natural ? { width: natural.width * scale, height: natural.height * scale } : { width: MASK, height: MASK };

  const clamp = React.useCallback(
    (next: { x: number; y: number }) => {
      const maxX = Math.max(0, (rendered.width - MASK) / 2);
      const maxY = Math.max(0, (rendered.height - MASK) / 2);
      return { x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) };
    },
    [rendered.height, rendered.width],
  );

  const applyZoom = (value: number) => {
    setZoom(value);
    const nextScale = baseScale * value;
    if (!natural) return;
    const maxX = Math.max(0, (natural.width * nextScale - MASK) / 2);
    const maxY = Math.max(0, (natural.height * nextScale - MASK) / 2);
    setOffset((prev) => ({ x: Math.min(maxX, Math.max(-maxX, prev.x)), y: Math.min(maxY, Math.max(-maxY, prev.y)) }));
  };

  const confirm = () => {
    const img = imgRef.current;
    if (!img || !natural || scale <= 0) return;
    const source = MASK / scale;
    const sx = Math.min(natural.width - source, Math.max(0, natural.width / 2 - source / 2 - offset.x / scale));
    const sy = Math.min(natural.height - source, Math.max(0, natural.height / 2 - source / 2 - offset.y / scale));
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_OUTPUT_SIZE;
    canvas.height = AVATAR_OUTPUT_SIZE;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(img, sx, sy, source, source, 0, 0, AVATAR_OUTPUT_SIZE, AVATAR_OUTPUT_SIZE);
    canvas.toBlob((blob) => {
      if (!blob) {
        onError();
        return;
      }
      onConfirm(new File([blob], "avatar.png", { type: "image/png" }));
    }, "image/png");
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("cropTitle")}</DialogTitle>
          <DialogDescription>{t("cropHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4">
          <div
            className="relative size-64 shrink-0 cursor-grab touch-none overflow-hidden rounded-full bg-muted select-none active:cursor-grabbing"
            onPointerDown={(event) => {
              drag.current = { x: event.clientX, y: event.clientY };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const start = drag.current;
              if (!start) return;
              const dx = event.clientX - start.x;
              const dy = event.clientY - start.y;
              drag.current = { x: event.clientX, y: event.clientY };
              setOffset((prev) => clamp({ x: prev.x + dx, y: prev.y + dy }));
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          >
            {/* `img` (not next/image): the source is a local object URL. */}
            {/* biome-ignore lint/performance/noImgElement: object URL preview */}
            <img
              ref={imgRef}
              src={url}
              alt=""
              draggable={false}
              className="absolute top-1/2 left-1/2 max-w-none"
              style={{
                width: rendered.width,
                height: rendered.height,
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
              onLoad={() => {
                const img = imgRef.current;
                if (img) setNatural({ width: img.naturalWidth, height: img.naturalHeight });
              }}
              onError={onError}
            />
          </div>
          <div className="grid w-full max-w-xs gap-1.5">
            <Label htmlFor="avatar-crop-zoom">{t("zoom")}</Label>
            <input
              id="avatar-crop-zoom"
              type="range"
              min={MIN_ZOOM * 100}
              max={MAX_ZOOM * 100}
              step={1}
              value={Math.round(zoom * 100)}
              disabled={!natural}
              onChange={(event) => applyZoom(Number(event.target.value) / 100)}
              className={cn("w-full accent-primary")}
            />
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t("cancel")}
          </Button>
          <Button type="button" disabled={!natural} onClick={confirm}>
            {t("usePhoto")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { AvatarCropDialog };
