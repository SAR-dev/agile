"use client";

import * as React from "react";

/**
 * A short, play-once story: `step` counts from 0 to `last` when the element scrolls into view, then rests.
 * Elements marked `data-flip="id"` glide from where they were to where they now are, so no offsets are
 * hard-coded. Without JavaScript, or with reduced motion, the graphic stays at `rest`.
 */
export function useStory(last: number, rest: number, ms = 1100) {
  const ref = React.useRef<HTMLDivElement>(null);
  const seen = React.useRef(new Map<string, { x: number; y: number }>());
  const [step, setStep] = React.useState(rest);
  const [playing, setPlaying] = React.useState(false);

  const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const replay = () => {
    if (playing || still()) return;
    setStep(0);
    setPlaying(true);
  };

  React.useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setStep(0);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setPlaying(true);
        observer.disconnect();
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (!playing) return;
    if (step >= last) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setStep(step + 1), ms);
    return () => clearTimeout(id);
  }, [playing, step, last, ms]);

  React.useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const origin = root.getBoundingClientRect();
    for (const el of root.querySelectorAll<HTMLElement>("[data-flip]")) {
      const id = el.dataset.flip;
      if (!id || getComputedStyle(el).visibility === "hidden") continue;
      const rect = el.getBoundingClientRect();
      const now = { x: rect.x - origin.x, y: rect.y - origin.y };
      const was = seen.current.get(id);
      seen.current.set(id, now);
      if (!playing || step === 0 || !was || (was.x === now.x && was.y === now.y)) continue;
      el.animate([{ transform: `translate(${was.x - now.x}px, ${was.y - now.y}px)` }, { transform: "none" }], {
        duration: 600,
        easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      });
    }
  }, [step, playing]);

  return { ref, step, playing, replay };
}
