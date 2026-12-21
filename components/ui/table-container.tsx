"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Sideways scroll wrapper for `Table`. Touch screens hide scrollbars, so an edge that has more
 * columns beyond it fades out. A mask works on any background and adds no extra element.
 */
export function TableContainer({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [more, setMore] = React.useState({ left: false, right: false });
  const measure = React.useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setMore((current) => (current.left === left && current.right === right ? current : { left, right }));
  }, []);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [measure]);

  const mask =
    more.left || more.right
      ? `linear-gradient(to right, ${more.left ? "transparent, black 2rem" : "black"}, ${more.right ? "black calc(100% - 2rem), transparent" : "black"})`
      : undefined;

  return (
    <div
      ref={ref}
      data-slot="table-container"
      onScroll={measure}
      style={mask ? { maskImage: mask } : undefined}
      className={cn("relative w-full overflow-x-auto", className)}
    >
      {children}
    </div>
  );
}
