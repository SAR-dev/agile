"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";

/** Width of the strip along each edge where the arrow shows (and where a dragged card scrolls). */
const EDGE = 64;
/** Hover scroll speed in pixels per second. */
const SPEED = 900;

type Side = -1 | 1;

/**
 * Horizontal board scroller without a scrollbar. Moving the pointer to an edge
 * shows an arrow; resting on the arrow scrolls, and clicking it jumps a column.
 * While a card is dragged the whole edge strip scrolls. Trackpad, Shift + wheel
 * and touch swipe keep working.
 */
export function BoardScroller({ dragging, children }: { dragging: boolean; children: React.ReactNode }) {
  const t = useTranslations("boardPage");
  const root = React.useRef<HTMLDivElement>(null);
  const viewport = React.useRef<HTMLDivElement>(null);
  const [room, setRoom] = React.useState({ left: false, right: false });
  const [near, setNear] = React.useState<Side | 0>(0);
  const [scrolling, setScrolling] = React.useState<Side | 0>(0);

  const measure = React.useCallback(() => {
    const node = viewport.current;
    if (!node) return;
    const left = node.scrollLeft > 1;
    const right = node.scrollLeft + node.clientWidth < node.scrollWidth - 1;
    setRoom((current) => (current.left === left && current.right === right ? current : { left, right }));
  }, []);

  // Columns come and go with filters and data, so measure after every render and on resize.
  React.useEffect(measure);
  React.useEffect(() => {
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  // Pointer position rather than hover events: the drag overlay sits under the cursor.
  React.useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const box = root.current?.getBoundingClientRect();
      if (!box || event.pointerType === "touch") return;
      const { clientX: x, clientY: y } = event;
      const inside = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      const side: Side | 0 = !inside ? 0 : x < box.left + EDGE ? -1 : x > box.right - EDGE ? 1 : 0;
      setNear(side);
      const arrow = side ? root.current?.querySelector(`[data-side="${side}"]`)?.getBoundingClientRect() : undefined;
      const onArrow = arrow !== undefined && x >= arrow.left && x <= arrow.right && y >= arrow.top && y <= arrow.bottom;
      setScrolling(side && (dragging || onArrow) ? side : 0);
    };
    const stop = () => {
      setNear(0);
      setScrolling(0);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    document.documentElement.addEventListener("pointerleave", stop);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      document.documentElement.removeEventListener("pointerleave", stop);
    };
  }, [dragging]);

  React.useEffect(() => {
    if (!scrolling) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      viewport.current?.scrollBy({ left: scrolling * SPEED * Math.min((time - last) / 1000, 0.05) });
      last = time;
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [scrolling]);

  const jump = (side: Side) => {
    const node = viewport.current;
    const column = node?.firstElementChild;
    if (!node || !column) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollBy({ left: side * (column.getBoundingClientRect().width + 16), behavior: calm ? "auto" : "smooth" });
  };

  const arrow = (side: Side) => {
    const Icon = side < 0 ? ChevronLeft : ChevronRight;
    if (!(side < 0 ? room.left : room.right)) return null;
    return (
      <div className={cn("pointer-events-none absolute inset-y-0 z-10 flex items-start", side < 0 ? "left-0" : "right-0")}>
        {/* Sticky keeps the arrow mid-screen on a board taller than the window. */}
        <button
          type="button"
          data-side={side}
          aria-label={t(side < 0 ? "scrollLeft" : "scrollRight")}
          onClick={() => jump(side)}
          className={cn(
            "sticky top-[45vh] my-4 flex h-20 w-8 items-center justify-center rounded-lg border border-border-strong bg-card text-foreground shadow-md outline-none transition-opacity focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/40",
            near === side ? "pointer-events-auto opacity-100" : "opacity-0",
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
        </button>
      </div>
    );
  };

  return (
    <div ref={root} data-slot="board-scroller" className="relative">
      {arrow(-1)}
      <div
        ref={viewport}
        data-board-viewport
        onScroll={measure}
        className="flex gap-4 overflow-x-auto pt-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {arrow(1)}
    </div>
  );
}
