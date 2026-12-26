"use client";

import "@excalidraw/excalidraw/index.css";
import { Excalidraw, exportToSvg, getSceneVersion, loadFromBlob } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from "@excalidraw/excalidraw/types";
import * as React from "react";
import { SKETCH_ASSET_PATH, sketchFile } from "@/lib/editor/sketch";
import { useResolvedTheme } from "@/lib/theme/use-resolved-theme";

// Excalidraw fetches its fonts from here and otherwise falls back to a public
// CDN the page CSP blocks. Set at module load, before the first render.
if (typeof window !== "undefined") {
  (window as unknown as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH = SKETCH_ASSET_PATH;
}

/** What the dialog can ask of a mounted canvas. */
export type SketchCanvasHandle = {
  /** The scene as an SVG file with the scene embedded, ready to upload as the sketch attachment. */
  exportFile: () => Promise<File>;
};

export type SketchCanvasState = {
  /** Nothing has been drawn (or everything was deleted). */
  empty: boolean;
  /** The drawing differs from what the canvas opened with. */
  dirty: boolean;
};

export type SketchCanvasProps = {
  /** Stored sketch (SVG text with the embedded scene) to edit; null starts a blank canvas. */
  initialSvg: string | null;
  /** Excalidraw language code, e.g. `en` or `ja-JP`. */
  langCode: string;
  /** Called once the canvas is mounted and can export. */
  onReady: (handle: SketchCanvasHandle) => void;
  /** Called when the drawing becomes empty/non-empty or dirty/clean. */
  onStateChange: (state: SketchCanvasState) => void;
  /** Called when the stored SVG holds no readable scene. */
  onLoadError: () => void;
};

/**
 * The Excalidraw drawing surface. Loaded lazily by `SketchEditorDialog` (the
 * package and its stylesheet are large and only needed once someone draws), so
 * nothing outside this file imports `@excalidraw/excalidraw`.
 */
export default function SketchCanvas({ initialSvg, langCode, onReady, onStateChange, onLoadError }: SketchCanvasProps) {
  const theme = useResolvedTheme();
  // undefined: still reading the stored scene; null: start blank.
  const [initialData, setInitialData] = React.useState<ExcalidrawInitialDataState | null | undefined>(initialSvg ? undefined : null);
  const callbacksRef = React.useRef({ onReady, onStateChange, onLoadError });
  callbacksRef.current = { onReady, onStateChange, onLoadError };
  const baselineRef = React.useRef<number | null>(null);
  const lastStateRef = React.useRef<SketchCanvasState | null>(null);

  React.useEffect(() => {
    if (!initialSvg) return;
    let cancelled = false;
    loadFromBlob(new Blob([initialSvg], { type: "image/svg+xml" }), null, null)
      .then((scene) => {
        if (cancelled) return;
        if (scene.elements.length === 0) throw new Error("no scene");
        setInitialData({ elements: scene.elements, appState: scene.appState, files: scene.files, scrollToContent: true });
      })
      .catch(() => {
        if (!cancelled) callbacksRef.current.onLoadError();
      });
    return () => {
      cancelled = true;
    };
  }, [initialSvg]);

  const handleApi = React.useCallback((api: ExcalidrawImperativeAPI) => {
    callbacksRef.current.onReady({
      exportFile: async () => {
        const svg = await exportToSvg({
          elements: api.getSceneElements(),
          // Always light, so a saved sketch reads the same wherever it is shown.
          appState: { ...api.getAppState(), exportEmbedScene: true, exportBackground: true, exportWithDarkMode: false },
          files: api.getFiles(),
          exportPadding: 16,
        });
        return sketchFile(new XMLSerializer().serializeToString(svg));
      },
    });
  }, []);

  const handleChange = React.useCallback((elements: Parameters<typeof getSceneVersion>[0]) => {
    const version = getSceneVersion(elements);
    // The first change event is the canvas settling on what it opened with.
    baselineRef.current ??= version;
    const next: SketchCanvasState = { empty: !elements.some((element) => !element.isDeleted), dirty: version !== baselineRef.current };
    const last = lastStateRef.current;
    if (last && last.empty === next.empty && last.dirty === next.dirty) return;
    lastStateRef.current = next;
    callbacksRef.current.onStateChange(next);
  }, []);

  // Waiting for the stored scene: the dialog shows its own loading state.
  if (initialData === undefined) return null;

  return (
    <Excalidraw
      excalidrawAPI={handleApi}
      initialData={initialData ?? undefined}
      onChange={handleChange}
      langCode={langCode}
      theme={theme}
      // Embedded frames are blocked by the page CSP, so the tool is switched off.
      validateEmbeddable={false}
      UIOptions={{ canvasActions: { loadScene: false, saveToActiveFile: false, export: false, saveAsImage: false } }}
    />
  );
}
