"use client";

import { Pause, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";

/** matchMedia-based reduced-motion check (avoids pulling motion/react into the landing bundle for one hook). */
export function usePrefersReducedMotion(): boolean {
  return React.useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia("(prefers-reduced-motion: reduce)");
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/** One page-wide pause switch: moving graphics need a way to stop it (WCAG 2.2.2). */
let paused = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const notify = () => {
  for (const listener of listeners) listener();
};
const usePaused = () =>
  React.useSyncExternalStore(
    subscribe,
    () => paused,
    () => false,
  );

/** How long a finished story rests before it starts again. */
const REST_MS = 1800;

/**
 * Plays steps 0..last on a loop, on screen or not. Renders the finished state on the server and
 * under reduced motion. `run` changes on every loop, for keys that must not animate backwards.
 */
export function useStory(last: number, ms: number) {
  const ref = React.useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const isPaused = usePaused();
  const [{ step, run }, setState] = React.useState({ step: last, run: 0 });

  React.useEffect(() => {
    setState({ step: reduced ? last : 0, run: 0 });
  }, [last, reduced]);

  React.useEffect(() => {
    if (reduced || isPaused) return;
    const id = setTimeout(
      () => setState((s) => (s.step < last ? { ...s, step: s.step + 1 } : { step: 0, run: s.run + 1 })),
      step < last ? ms : REST_MS,
    );
    return () => clearTimeout(id);
  }, [reduced, isPaused, step, last, ms]);

  return { ref, step, run };
}

export function PauseButton() {
  const t = useTranslations("landing");
  const isPaused = usePaused();
  const Icon = isPaused ? Play : Pause;
  return (
    <Button
      variant="secondary"
      size="sm"
      className="fixed right-3 bottom-3 z-50 motion-reduce:hidden"
      onClick={() => {
        paused = !paused;
        notify();
      }}
    >
      <Icon className="size-4" aria-hidden="true" />
      {t(isPaused ? "preview.play" : "preview.pause")}
    </Button>
  );
}
