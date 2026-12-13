"use client";

import { Pause, Play } from "lucide-react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** One page-wide pause switch: looping motion needs a way to stop it (WCAG 2.2.2). */
let paused = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const usePaused = () =>
  React.useSyncExternalStore(
    subscribe,
    () => paused,
    () => false,
  );

/** Loops run only while on screen, not paused, and without a reduced-motion preference. */
function useActive(ref: React.RefObject<Element | null>) {
  const inView = useInView(ref);
  const reduced = useReducedMotion();
  const isPaused = usePaused();
  return inView && !reduced && !isPaused;
}

/** Steps 0..last forever, resting `hold` extra beats on the finished state. `cycle` counts restarts. */
export function useLoop(last: number, ms: number, hold = 2) {
  const ref = React.useRef<HTMLDivElement>(null);
  const active = useActive(ref);
  const [tick, setTick] = React.useState(0);
  React.useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) setTick(last);
  }, [last]);
  React.useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setTick((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [active, ms]);
  const length = last + 1 + hold;
  return { ref, tick, step: Math.min(tick % length, last), cycle: Math.floor(tick / length) };
}

const BEAT = 4;
const KINDS = {
  pop: { keys: { scale: [1, 1.2, 1] }, duration: 0.6 },
  swing: { keys: { rotate: [0, 14, -10, 6, 0] }, duration: 0.8 },
  bob: { keys: { y: [0, -3, 0] }, duration: BEAT },
  grow: { keys: { scaleY: [1, 0.55, 1] }, duration: BEAT },
  fill: { keys: { scaleX: [1, 0.55, 1] }, duration: BEAT },
};
const REST = { scale: 1, scaleX: 1, scaleY: 1, rotate: 0, y: 0 };

/** A small ambient loop. Every kind repeats on the same four-second beat, so the page stays in step. */
export function Loop({
  kind,
  delay = 0,
  className,
  style,
  children,
}: {
  kind: keyof typeof KINDS;
  delay?: number;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const active = useActive(ref);
  const { keys, duration } = KINDS[kind];
  return (
    <motion.span
      ref={ref}
      className={cn("inline-block", className)}
      style={{ ...style, originX: kind === "fill" ? 0 : 0.5, originY: kind === "grow" ? 1 : kind === "swing" ? 0 : 0.5 }}
      animate={active ? keys : REST}
      transition={active ? { duration, delay, repeat: Number.POSITIVE_INFINITY, repeatDelay: BEAT - duration } : { duration: 0.2 }}
    >
      {children}
    </motion.span>
  );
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
        for (const listener of listeners) listener();
      }}
    >
      <Icon className="size-4" aria-hidden="true" />
      {t(isPaused ? "preview.play" : "preview.pause")}
    </Button>
  );
}
