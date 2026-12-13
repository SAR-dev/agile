"use client";

import * as React from "react";

/**
 * Holds the `reveal-*` animations inside it until it scrolls into view.
 * Content already on screen, and pages without JavaScript, animate on load.
 */
export function Reveal({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el || el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.reveal = "wait";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        delete el.dataset.reveal;
        observer.disconnect();
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    observer.observe(el);
    return () => {
      delete el.dataset.reveal;
      observer.disconnect();
    };
  }, []);
  return <div ref={ref}>{children}</div>;
}
