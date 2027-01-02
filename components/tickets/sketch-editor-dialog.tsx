"use client";

import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { sketchLangCode } from "@/lib/editor/sketch";
import type { SketchCanvasHandle, SketchCanvasState } from "./sketch-canvas";

// The drawing surface and its stylesheet are large, so they load on first open.
const SketchCanvas = React.lazy(() => import("./sketch-canvas"));

export type SketchEditorDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Stored sketch (SVG text with the embedded scene) to edit; null/undefined starts blank. */
  initialSvg?: string | null;
  caption?: string;
  /**
   * Called with the exported SVG on Save. Resolve to upload and persist; reject
   * shows the save-failed toast and keeps the dialog open.
   */
  onSave: (file: File) => Promise<void>;
  /** Called when the dialog closes without saving (Cancel, the close button, or a confirmed discard). */
  onCancel?: () => void;
};

/**
 * Full-screen Excalidraw editor for a sketch block. It deliberately ignores
 * Escape and outside clicks (Excalidraw uses Escape itself, and a stray click
 * should not throw a drawing away) and asks before discarding unsaved changes.
 */
export function SketchEditorDialog({ open, onOpenChange, initialSvg, caption, onSave, onCancel }: SketchEditorDialogProps) {
  const t = useTranslations("editor");
  const title = caption?.trim() ? caption : t("sketchCaptionDefault");
  const finish = (saved: boolean) => {
    onOpenChange(false);
    if (!saved) onCancel?.();
  };
  return (
    // Closing always goes through the body, so Radix's own close paths are ignored.
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent
        showClose={false}
        className="flex h-[calc(100dvh-2rem)] max-w-[calc(100%-2rem)] flex-col gap-3 p-0 sm:max-w-6xl"
        data-slot="sketch-editor-dialog"
        onEscapeKeyDown={(event) => event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <SketchEditorBody title={title} initialSvg={initialSvg ?? null} onSave={onSave} onFinish={finish} />
      </DialogContent>
    </Dialog>
  );
}

/** Mounted only while the dialog is open, so every open starts from clean state. */
function SketchEditorBody({
  title,
  initialSvg,
  onSave,
  onFinish,
}: {
  title: string;
  initialSvg: string | null;
  onSave: (file: File) => Promise<void>;
  onFinish: (saved: boolean) => void;
}) {
  const t = useTranslations("editor");
  const tc = useTranslations("common");
  const locale = useLocale();
  const handleRef = React.useRef<SketchCanvasHandle | null>(null);
  const [ready, setReady] = React.useState(false);
  const [state, setState] = React.useState<SketchCanvasState>({ empty: true, dirty: false });
  const [saving, setSaving] = React.useState(false);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = React.useState(false);

  const requestClose = () => {
    if (saving) return;
    if (state.dirty) setConfirmingDiscard(true);
    else onFinish(false);
  };

  const save = async () => {
    const handle = handleRef.current;
    if (!handle || saving) return;
    setSaving(true);
    try {
      const file = await handle.exportFile();
      await onSave(file);
      onFinish(true);
    } catch {
      setSaving(false);
      toast.error(t("sketchSaveFailed"));
    }
  };

  return (
    <>
      <DialogHeader className="border-b border-border px-4 pt-4 pr-12 pb-3">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{t("sketchEditorDescription")}</DialogDescription>
        <button
          type="button"
          aria-label={tc("close")}
          onClick={requestClose}
          className="absolute top-3 right-3 rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </DialogHeader>

      <div className="relative min-h-0 flex-1 border-y border-border" data-slot="sketch-editor-canvas">
        {loadFailed ? (
          <div className="p-4" data-sketch-error="load">
            <Alert variant="destructive">
              <AlertDescription>{t("sketchLoadFailed")}</AlertDescription>
            </Alert>
          </div>
        ) : (
          <>
            {ready ? null : <Skeleton aria-label={t("sketchLoading")} className="absolute inset-0 rounded-none" />}
            <div className="absolute inset-0">
              <React.Suspense fallback={null}>
                <SketchCanvas
                  initialSvg={initialSvg}
                  langCode={sketchLangCode(locale)}
                  onReady={(handle) => {
                    handleRef.current = handle;
                    setReady(true);
                  }}
                  onStateChange={setState}
                  onLoadError={() => setLoadFailed(true)}
                />
              </React.Suspense>
            </div>
          </>
        )}
      </div>

      <DialogFooter className="items-center px-4 pb-4">
        {confirmingDiscard ? (
          <>
            <p role="alert" className="mr-auto text-sm text-muted-foreground">
              {t("sketchDiscardPrompt")}
            </p>
            <Button type="button" variant="secondary" onClick={() => setConfirmingDiscard(false)}>
              {t("sketchKeepEditing")}
            </Button>
            <Button type="button" variant="destructive" onClick={() => onFinish(false)}>
              {t("sketchDiscard")}
            </Button>
          </>
        ) : (
          <>
            <Button type="button" variant="secondary" onClick={requestClose} disabled={saving}>
              {tc("cancel")}
            </Button>
            <Button type="button" onClick={() => void save()} disabled={!ready || state.empty || saving || loadFailed}>
              {saving ? t("sketchSaving") : t("sketchSave")}
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}
