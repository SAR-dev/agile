"use client";

import * as React from "react";

/** A dependency being drawn: `x`/`y` are relative to the arrow layer. */
export type LinkDraft = { sourceId: string; x: number; y: number; targetId: string | null };

/** The bar under the pointer, looking through the arrows and lines drawn above it. */
function barAt(x: number, y: number): string | null {
  for (const element of document.elementsFromPoint(x, y)) {
    const bar = element.closest<HTMLElement>("[data-gantt-bar]");
    if (bar) return bar.dataset.ganttBar ?? null;
  }
  return null;
}

/** Drag from a bar's handle onto another bar. Escape or a cancelled pointer drops the draft. */
export function useLinkDrag(originRef: React.RefObject<SVGSVGElement | null>, onLink: (sourceId: string, targetId: string) => void) {
  const [draft, setDraft] = React.useState<LinkDraft | null>(null);
  const stopRef = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => stopRef.current?.(), []);

  const begin = (event: React.PointerEvent<HTMLElement>, sourceId: string) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const at = (moveEvent: { clientX: number; clientY: number }): LinkDraft => {
      const origin = originRef.current?.getBoundingClientRect();
      const target = barAt(moveEvent.clientX, moveEvent.clientY);
      return {
        sourceId,
        x: moveEvent.clientX - (origin?.left ?? 0),
        y: moveEvent.clientY - (origin?.top ?? 0),
        targetId: target === sourceId ? null : target,
      };
    };
    const move = (moveEvent: PointerEvent) => setDraft(at(moveEvent));
    const up = (upEvent: PointerEvent) => {
      const { targetId } = at(upEvent);
      stop();
      if (targetId) onLink(sourceId, targetId);
    };
    const key = (keyEvent: KeyboardEvent) => {
      if (keyEvent.key === "Escape") stop();
    };
    const stop = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", stop);
      window.removeEventListener("keydown", key);
      stopRef.current = null;
      setDraft(null);
    };
    stopRef.current?.();
    stopRef.current = stop;
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", stop);
    window.addEventListener("keydown", key);
    setDraft(at(event.nativeEvent));
  };

  return { draft, begin };
}
