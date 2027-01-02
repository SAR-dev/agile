"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  embedUrlFor,
  exportMessage,
  isDiagramsOrigin,
  loadMessage,
  originOf,
  parseDiagramMessage,
  pngBytesFromDataUrl,
  saveMessage,
  validateDiagramExport,
} from "@/lib/editor/diagram-protocol";

/** How long to wait for the editor handshake / an export reply before failing. */
const HANDSHAKE_TIMEOUT_MS = 20_000;
const EXPORT_TIMEOUT_MS = 15_000;
/** After asking the editor to save, wait this long for its xml reply before exporting with what we have. */
const SAVE_REPLY_GRACE_MS = 800;

type Phase = "loading" | "ready" | "saving" | "exporting" | "failed";

let diagramsConfigPromise: Promise<string | null> | null = null;

/**
 * Runtime diagrams URL from /api/diagrams/config (server env), cached for the
 * page. Null means unconfigured — the frame is then never rendered.
 */
export function fetchDiagramsUrl(): Promise<string | null> {
  diagramsConfigPromise ??= fetch("/api/diagrams/config", { headers: { accept: "application/json" } })
    .then((response) => (response.ok ? response.json() : null))
    .then((body: { url?: unknown } | null) => (typeof body?.url === "string" && body.url ? body.url : null))
    .catch(() => null);
  return diagramsConfigPromise;
}

export type DiagramEditorFrameProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Diagram XML to load into the editor (the stored SVG with embedded xml); null/undefined starts blank. */
  initialXml?: string | null;
  caption?: string;
  /** Override the configured diagrams URL (tests/showcase); defaults to the runtime config fetch. */
  diagramsUrl?: string | null;
  /**
   * Called with the exported file on Save (SVG text, or PNG bytes). Resolve
   * to upload/persist; reject shows the save-failed toast and keeps the
   * overlay open.
   */
  onSave: (file: File) => Promise<void>;
  /** Called when the overlay closes without saving (explicit Cancel, editor exit, or the dialog X). */
  onCancel?: () => void;
};

/**
 * Full-screen draw.io embed overlay. Owns the iframe and the postMessage
 * protocol state machine; every message is origin-checked against the
 * configured diagrams origin exactly, and exports are validated as bounded
 * SVG/PNG payloads before becoming File bytes — never innerHTML.
 */
export function DiagramEditorFrame({ open, onOpenChange, initialXml, caption, diagramsUrl, onSave, onCancel }: DiagramEditorFrameProps) {
  const t = useTranslations("editor");
  const [runtimeUrl, setRuntimeUrl] = React.useState<string | null | undefined>(diagramsUrl !== undefined ? diagramsUrl : undefined);
  const [phase, setPhase] = React.useState<Phase>("loading");
  const [saving, setSaving] = React.useState(false);
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const latestXmlRef = React.useRef<string | null>(null);
  const phaseRef = React.useRef<Phase>("loading");
  const pendingSaveRef = React.useRef(false);
  const saveTimerRef = React.useRef<number | null>(null);
  const timeoutRef = React.useRef<number | null>(null);
  const onSaveRef = React.useRef(onSave);
  onSaveRef.current = onSave;
  const onCancelRef = React.useRef(onCancel);
  onCancelRef.current = onCancel;

  const configuredUrl = diagramsUrl !== undefined ? diagramsUrl : runtimeUrl;
  const expectedOrigin = originOf(configuredUrl ?? null);
  const embedUrl = configuredUrl ? embedUrlFor(configuredUrl) : null;

  const setPhaseBoth = React.useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearTimers = React.useCallback(() => {
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
    saveTimerRef.current = null;
    timeoutRef.current = null;
  }, []);

  const close = React.useCallback(
    (saved: boolean) => {
      clearTimers();
      pendingSaveRef.current = false;
      setSaving(false);
      setPhaseBoth("loading");
      onOpenChange(false);
      if (!saved) onCancelRef.current?.();
    },
    [clearTimers, onOpenChange, setPhaseBoth],
  );

  React.useEffect(() => {
    if (diagramsUrl !== undefined) {
      setRuntimeUrl(diagramsUrl);
      return;
    }
    if (!open || runtimeUrl !== undefined) return;
    let cancelled = false;
    void fetchDiagramsUrl().then((url) => {
      if (!cancelled) setRuntimeUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [open, diagramsUrl, runtimeUrl]);

  const postToEditor = React.useCallback(
    (message: unknown) => {
      const origin = originOf(configuredUrl ?? null);
      const win = iframeRef.current?.contentWindow;
      if (!origin || !win) return;
      win.postMessage(JSON.stringify(message), origin);
    },
    [configuredUrl],
  );

  const requestExport = React.useCallback(() => {
    setPhaseBoth("exporting");
    postToEditor(exportMessage("svg", latestXmlRef.current));
    clearTimers();
    timeoutRef.current = window.setTimeout(() => {
      setPhaseBoth("failed");
      toast.error(t("diagramLoadFailed"));
    }, EXPORT_TIMEOUT_MS);
  }, [clearTimers, postToEditor, setPhaseBoth, t]);

  const requestExportRef = React.useRef(requestExport);
  requestExportRef.current = requestExport;

  React.useEffect(() => {
    if (!open) {
      clearTimers();
      return;
    }
    latestXmlRef.current = null;
    pendingSaveRef.current = false;
    setSaving(false);
    setPhaseBoth("loading");
    if (!configuredUrl) return;
    timeoutRef.current = window.setTimeout(() => {
      if (phaseRef.current === "loading") {
        setPhaseBoth("failed");
        toast.error(t("diagramLoadFailed"));
      }
    }, HANDSHAKE_TIMEOUT_MS);
    return clearTimers;
  }, [open, configuredUrl, clearTimers, setPhaseBoth, t]);

  React.useEffect(() => {
    if (!open) return;
    const onMessage = (event: MessageEvent) => {
      const origin = originOf(configuredUrl ?? null);
      if (!isDiagramsOrigin(event.origin, origin)) return;
      if (iframeRef.current && event.source !== iframeRef.current.contentWindow) return;
      const msg = parseDiagramMessage(event.data);
      if (!msg) return;
      switch (msg.event) {
        case "init": {
          clearTimers();
          latestXmlRef.current = initialXml ?? null;
          // The embed editor stays on its spinner until it gets load, so a new
          // blank diagram sends it too (without xml).
          postToEditor(loadMessage(initialXml));
          setPhaseBoth("ready");
          break;
        }
        case "save":
        case "autosave": {
          latestXmlRef.current = msg.xml;
          if (pendingSaveRef.current && phaseRef.current === "saving") {
            pendingSaveRef.current = false;
            requestExportRef.current();
          }
          break;
        }
        case "export": {
          if (phaseRef.current !== "exporting") break;
          const exported = validateDiagramExport(msg.data);
          if (!exported) {
            setPhaseBoth("failed");
            toast.error(t("diagramSaveFailed"));
            break;
          }
          void (async () => {
            try {
              setSaving(true);
              const file =
                exported.kind === "svg"
                  ? new File([exported.text], "diagram.svg", { type: "image/svg+xml" })
                  : (() => {
                      const bytes = pngBytesFromDataUrl(exported.dataUrl);
                      if (!bytes) throw new Error("invalid png export");
                      return new File([bytes], "diagram.png", { type: "image/png" });
                    })();
              await onSaveRef.current(file);
              close(true);
            } catch {
              setSaving(false);
              setPhaseBoth("ready");
              toast.error(t("diagramSaveFailed"));
            }
          })();
          break;
        }
        case "exit": {
          close(false);
          break;
        }
        case "load": {
          break;
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [open, configuredUrl, initialXml, postToEditor, clearTimers, close, setPhaseBoth, t]);

  const handleSave = () => {
    if (phase !== "ready" || saving) return;
    setPhaseBoth("saving");
    pendingSaveRef.current = true;
    postToEditor(saveMessage());
    saveTimerRef.current = window.setTimeout(() => {
      if (pendingSaveRef.current && phaseRef.current === "saving") {
        pendingSaveRef.current = false;
        requestExportRef.current();
      }
    }, SAVE_REPLY_GRACE_MS);
  };

  const title = caption?.trim() ? caption : t("diagramCaptionDefault");
  const unconfigured = open && configuredUrl === null;
  const invalid = open && !!configuredUrl && !embedUrl;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close(false);
      }}
    >
      <DialogContent
        className="flex h-[calc(100dvh-2rem)] max-w-[calc(100%-2rem)] flex-col gap-3 p-0 sm:max-w-5xl"
        data-slot="diagram-editor-frame"
      >
        <DialogHeader className="border-b border-border px-4 pt-4 pr-12 pb-3">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t("diagramEditorDescription")}</DialogDescription>
        </DialogHeader>

        {unconfigured ? (
          <div className="min-h-0 flex-1 overflow-auto px-4" data-diagram-error="unconfigured">
            <Alert variant="destructive">
              <AlertTitle>{t("diagramUnconfiguredTitle")}</AlertTitle>
              <AlertDescription>{t("diagramUnconfiguredBody")}</AlertDescription>
            </Alert>
          </div>
        ) : invalid ? (
          <div className="min-h-0 flex-1 overflow-auto px-4" data-diagram-error="invalid">
            <Alert variant="destructive">
              <AlertTitle>{t("diagramInvalidTitle")}</AlertTitle>
              <AlertDescription>{t("diagramInvalidBody", { url: configuredUrl ?? "" })}</AlertDescription>
            </Alert>
          </div>
        ) : embedUrl && expectedOrigin ? (
          <div className="relative min-h-0 flex-1 border-y border-border">
            <iframe
              ref={iframeRef}
              key={embedUrl}
              src={embedUrl}
              title={title}
              className="absolute inset-0 h-full w-full"
              sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-downloads"
            />
            {phase === "loading" ? (
              <div role="status" aria-busy="true" className="absolute inset-0 flex items-center justify-center bg-muted/40 px-4">
                <div className="flex w-full max-w-md flex-col items-center gap-3">
                  <Skeleton className="h-32 w-full" />
                  <span className="text-sm text-muted-foreground">{t("diagramLoading")}</span>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center border-y border-border bg-muted/40 px-4">
            <div role="status" aria-busy="true" className="flex w-full max-w-md flex-col items-center gap-3">
              <Skeleton className="h-32 w-full" />
              <span className="text-sm text-muted-foreground">{t("diagramLoading")}</span>
            </div>
          </div>
        )}

        <DialogFooter className="px-4 pb-4">
          <Button type="button" variant="secondary" disabled={saving} onClick={() => close(false)}>
            {t("diagramCancel")}
          </Button>
          <Button type="button" disabled={phase !== "ready" || saving || unconfigured || invalid} onClick={handleSave}>
            {saving ? t("diagramSaving") : t("diagramSave")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
