"use client";

import * as React from "react";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 12;
/** One press of the − or + button. */
const STEP = 1.5;
const KEY = "day-plan.timeline-zoom";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** WebKit's trackpad pinch event, which TypeScript's DOM types leave out. */
type GestureEvent = Event & { scale: number; clientX: number };

/**
 * Horizontal zoom for the team timeline. 1 is "Fit". The time under the
 * fingers or pointer stays where it is: each change remembers which fraction of
 * the day sat at which x, and scrolls there once the new width is laid out.
 *
 * `nameWidth` is the sticky column, which does not stretch.
 */
export function useTimelineZoom(nameWidth: number) {
  const [box, setBox] = React.useState<HTMLDivElement | null>(null);
  const [zoom, setZoom] = React.useState(MIN_ZOOM);
  const current = React.useRef(MIN_ZOOM);
  const anchor = React.useRef<{ x: number; fraction: number } | null>(null);
  const drag = React.useRef<{ clientX: number; zoom: number; fraction: number } | null>(null);

  // Read after mount: the server does not know this browser's choice.
  React.useEffect(() => {
    try {
      const stored = Number(window.localStorage.getItem(KEY));
      if (!Number.isFinite(stored) || stored <= MIN_ZOOM) return;
      current.current = Math.min(stored, MAX_ZOOM);
      setZoom(current.current);
    } catch {
      // Storage can be blocked: start at Fit.
    }
  }, []);

  /** The fraction of the day under a viewport x. */
  const fractionAt = React.useCallback(
    (clientX: number) => {
      if (!box) return 0;
      const line = box.scrollWidth - nameWidth;
      const x = clientX - box.getBoundingClientRect().left;
      return line > 0 ? clamp((box.scrollLeft + x - nameWidth) / line, 0, 1) : 0;
    },
    [box, nameWidth],
  );

  /** Without `clientX` the middle of the visible hours is held still. */
  const zoomTo = React.useCallback(
    (next: number, clientX?: number, fraction?: number) => {
      const value = clamp(next, MIN_ZOOM, MAX_ZOOM);
      if (!box || value === current.current) return;
      const left = box.getBoundingClientRect().left;
      const at = clientX ?? left + nameWidth + (box.clientWidth - nameWidth) / 2;
      anchor.current = { x: at - left, fraction: fraction ?? fractionAt(at) };
      current.current = value;
      setZoom(value);
      try {
        window.localStorage.setItem(KEY, String(value));
      } catch {
        // Not remembered, still zoomed.
      }
    },
    [box, nameWidth, fractionAt],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the new zoom has been laid out.
  React.useLayoutEffect(() => {
    const held = anchor.current;
    if (!box || !held) return;
    anchor.current = null;
    box.scrollLeft = Math.max(0, nameWidth + held.fraction * (box.scrollWidth - nameWidth) - held.x);
  }, [zoom]);

  // Native listeners: React's wheel and touch listeners are passive and cannot stop the page zooming.
  React.useEffect(() => {
    if (!box) return;
    let pinch: { distance: number; zoom: number; fraction: number } | null = null;
    let gesture: { zoom: number; fraction: number } | null = null;

    const onWheel = (event: WheelEvent) => {
      // A trackpad pinch arrives as Ctrl + wheel. Plain scrolling is left alone.
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      zoomTo(current.current * Math.exp(-clamp(delta, -25, 25) * 0.01), event.clientX);
    };

    // Touch events, not pointer events: the browser cancels pointers once it starts panning.
    const spread = ({ touches }: TouchEvent) => {
      const [a, b] = [touches[0], touches[1]];
      if (touches.length !== 2 || !a || !b) return null;
      return { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), middle: (a.clientX + b.clientX) / 2 };
    };
    const onTouchStart = (event: TouchEvent) => {
      const now = spread(event);
      pinch = now ? { distance: now.distance, zoom: current.current, fraction: fractionAt(now.middle) } : null;
    };
    const onTouchMove = (event: TouchEvent) => {
      const now = spread(event);
      if (!pinch || !now || pinch.distance === 0) return;
      event.preventDefault();
      zoomTo(pinch.zoom * (now.distance / pinch.distance), now.middle, pinch.fraction);
    };
    const onTouchEnd = (event: TouchEvent) => {
      if (event.touches.length < 2) pinch = null;
    };

    // Safari on a Mac reports a trackpad pinch as gesture events instead of Ctrl + wheel.
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      gesture = { zoom: current.current, fraction: fractionAt((event as GestureEvent).clientX) };
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      // iOS sends these next to the touch events, which already handle it.
      if (!gesture || pinch) return;
      const { scale, clientX } = event as GestureEvent;
      zoomTo(gesture.zoom * scale, clientX, gesture.fraction);
    };

    const active = { passive: false };
    box.addEventListener("wheel", onWheel, active);
    box.addEventListener("touchstart", onTouchStart, active);
    box.addEventListener("touchmove", onTouchMove, active);
    box.addEventListener("touchend", onTouchEnd);
    box.addEventListener("touchcancel", onTouchEnd);
    box.addEventListener("gesturestart", onGestureStart, active);
    box.addEventListener("gesturechange", onGestureChange, active);
    return () => {
      box.removeEventListener("wheel", onWheel);
      box.removeEventListener("touchstart", onTouchStart);
      box.removeEventListener("touchmove", onTouchMove);
      box.removeEventListener("touchend", onTouchEnd);
      box.removeEventListener("touchcancel", onTouchEnd);
      box.removeEventListener("gesturestart", onGestureStart);
      box.removeEventListener("gesturechange", onGestureChange);
    };
  }, [box, zoomTo, fractionAt]);

  const stopDrag = () => {
    drag.current = null;
  };

  /** Mouse drag on the hour header: right stretches, left shrinks. */
  const dragProps = {
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drag.current = { clientX: event.clientX, zoom: current.current, fraction: fractionAt(event.clientX) };
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const from = drag.current;
      if (from) zoomTo(from.zoom * Math.exp((event.clientX - from.clientX) / 200), from.clientX, from.fraction);
    },
    onPointerUp: stopDrag,
    onPointerCancel: stopDrag,
    onLostPointerCapture: stopDrag,
  };

  return {
    box,
    ref: setBox,
    zoom,
    zoomIn: () => zoomTo(current.current * STEP),
    zoomOut: () => zoomTo(current.current / STEP),
    fit: () => zoomTo(MIN_ZOOM),
    dragProps,
  };
}
