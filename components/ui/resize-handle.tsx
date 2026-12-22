"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

type Bounds = { defaultWidth: number; min: number; max: number };

/**
 * A panel width the user can drag, remembered in this browser. The server and the
 * first client render use the default; the stored width is applied after mount.
 */
function useResizableWidth(storageKey: string, { defaultWidth, min, max }: Bounds) {
  const [width, setWidth] = React.useState(defaultWidth);
  const clamp = React.useCallback((value: number) => Math.min(max, Math.max(min, Math.round(value))), [min, max]);

  React.useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem(storageKey));
      if (stored > 0) setWidth(clamp(stored));
    } catch {
      // Storage can be blocked; the default width still works.
    }
  }, [storageKey, clamp]);

  const resize = React.useCallback(
    (value: number) => {
      const next = clamp(value);
      setWidth(next);
      try {
        window.localStorage.setItem(storageKey, String(next));
      } catch {
        // The width then lasts for this visit only.
      }
    },
    [storageKey, clamp],
  );

  return { width, min, max, defaultWidth, resize };
}

const STEP = 10;
const BIG_STEP = 40;

/**
 * A draggable divider laid over a panel border. `edge` is the side of the panel it
 * sits on. Arrow keys move it (Shift for larger steps), Home and End jump to the
 * limits, and a double click restores the default.
 */
function ResizeHandle({
  label,
  edge,
  panel,
  className,
  style,
}: {
  label: string;
  edge: "left" | "right";
  panel: ReturnType<typeof useResizableWidth>;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { width, min, max, defaultWidth, resize } = panel;
  const drag = React.useRef<{ x: number; width: number } | null>(null);
  // Dragging the left edge of a panel leftwards makes it wider.
  const direction = edge === "right" ? 1 : -1;

  const stop = () => {
    drag.current = null;
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable window splitter; <hr> cannot be operated
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-slot="resize-handle"
      style={style}
      className={cn("group w-2 cursor-col-resize touch-none select-none justify-center outline-none", className)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (drag.current) resize(drag.current.width + (event.clientX - drag.current.x) * direction);
      }}
      onPointerUp={stop}
      onLostPointerCapture={stop}
      onDoubleClick={() => resize(defaultWidth)}
      onKeyDown={(event) => {
        const step = (event.shiftKey ? BIG_STEP : STEP) * direction;
        const next =
          event.key === "ArrowRight"
            ? width + step
            : event.key === "ArrowLeft"
              ? width - step
              : event.key === "Home"
                ? min
                : event.key === "End"
                  ? max
                  : null;
        if (next === null) return;
        event.preventDefault();
        resize(next);
      }}
    >
      <span
        aria-hidden="true"
        className="h-full w-0.5 transition-colors group-hover:bg-primary/40 group-focus-visible:bg-primary group-active:bg-primary"
      />
    </div>
  );
}

export { ResizeHandle, useResizableWidth };
