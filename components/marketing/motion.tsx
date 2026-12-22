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
export const togglePaused = () => {
  paused = !paused;
  notify();
};
export const usePaused = () =>
  React.useSyncExternalStore(
    subscribe,
    () => paused,
    () => false,
  );

/*
 * The stage: one story plays at a time, the one nearest the middle of the screen. It then rests on its finished
 * state until it leaves the screen (or is hovered), and the next visible story takes its turn.
 */
type Actor = { start: () => void; reset: () => void; done: boolean };
const actors = new Map<Element, Actor>();
let active: Element | null = null;
let frame = 0;

const notify = () => {
  for (const listener of listeners) listener();
};

/** Share of the element (or of the viewport, if the element is taller) that is on screen. */
function seen(el: Element) {
  const { top, bottom, height } = el.getBoundingClientRect();
  return (Math.min(bottom, window.innerHeight) - Math.max(top, 0)) / (Math.min(height, window.innerHeight) || 1);
}

const offCentre = (el: Element) => {
  const { top, height } = el.getBoundingClientRect();
  return Math.abs(top + height / 2 - window.innerHeight / 2);
};

function cue() {
  for (const [el, actor] of actors) {
    if ((actor.done || el === active) && seen(el) <= (el === active ? 0.25 : 0)) {
      actor.done = false;
      actor.reset();
      if (el === active) active = null;
    }
  }
  if (!active) {
    const next = [...actors].filter(([el, actor]) => !actor.done && seen(el) >= 0.6).sort(([a], [b]) => offCentre(a) - offCentre(b))[0];
    if (next) {
      active = next[0];
      next[1].start();
    }
  }
  notify();
}

const schedule = () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(cue);
};

function join(el: Element, actor: Actor) {
  actors.set(el, actor);
  actor.reset();
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  schedule();
  return () => {
    actors.delete(el);
    if (active === el) active = null;
    if (!actors.size) {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    }
  };
}

function replay(el: Element) {
  const actor = actors.get(el);
  if (!actor?.done) return;
  if (active) actors.get(active)?.reset();
  active = el;
  actor.done = false;
  actor.start();
  notify();
}

/** How long a finished story holds the stage before the next one starts. */
const REST_MS = 700;

/**
 * Plays steps 0..last once when it is this graphic's turn. Renders the finished state on the server and
 * under reduced motion. `run` changes on every play, for keys that must not animate backwards.
 */
export function useStory(last: number, ms: number) {
  const ref = React.useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  const isPaused = usePaused();
  const [state, setState] = React.useState({ step: last, run: 0, playing: false });
  const { step, run, playing } = state;

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      setState((s) => ({ ...s, step: last, playing: false }));
      return;
    }
    const leave = join(el, {
      done: false,
      start: () => setState((s) => ({ step: 0, run: s.run + 1, playing: true })),
      reset: () => setState((s) => ({ ...s, step: 0, playing: false })),
    });
    const hover = (event: Event) => {
      if ((event as PointerEvent).pointerType === "mouse") replay(el);
    };
    el.addEventListener("pointerenter", hover);
    return () => {
      el.removeEventListener("pointerenter", hover);
      leave();
    };
  }, [last, reduced]);

  React.useEffect(() => {
    if (!playing || isPaused) return;
    const id = setTimeout(
      () => {
        if (step < last) {
          setState((s) => ({ ...s, step: s.step + 1 }));
          return;
        }
        setState((s) => ({ ...s, playing: false }));
        const el = ref.current;
        const actor = el && actors.get(el);
        if (!actor || el !== active) return;
        actor.done = true;
        active = null;
        cue();
      },
      step < last ? ms : REST_MS,
    );
    return () => clearTimeout(id);
  }, [playing, isPaused, step, last, ms]);

  return { ref, step, run };
}

export function PauseButton() {
  const t = useTranslations("landing");
  const isPaused = usePaused();
  const playing = React.useSyncExternalStore(
    subscribe,
    () => active !== null,
    () => false,
  );
  // Only offered when there is something to stop or resume, so it never covers the still hero.
  if (!playing && !isPaused) return null;
  const Icon = isPaused ? Play : Pause;
  return (
    <Button variant="secondary" size="sm" className="fixed right-3 bottom-3 z-50 motion-reduce:hidden" onClick={togglePaused}>
      <Icon className="size-4" aria-hidden="true" />
      {t(isPaused ? "preview.play" : "preview.pause")}
    </Button>
  );
}
