"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DiagramScreen, PlanScreen, RoadmapScreen, UploadScreen } from "./carousel-screens";
import { togglePaused, usePaused, usePrefersReducedMotion } from "./motion";

const SLIDES = [
  { key: "plan", Screen: PlanScreen },
  { key: "diagrams", Screen: DiagramScreen },
  { key: "uploads", Screen: UploadScreen },
  { key: "roadmap", Screen: RoadmapScreen },
] as const;

const INTERVAL_MS = 6000;

/** Four product screens. Slides share one grid cell, so the frame keeps the height of the tallest and never jumps. */
export function Carousel() {
  const t = useTranslations("landing.carousel");
  const reduced = usePrefersReducedMotion();
  const paused = usePaused();
  const [index, setIndex] = React.useState(0);
  const [hovered, setHovered] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const running = !reduced && !paused && !hovered && !focused;
  const go = (next: number) => setIndex((next + SLIDES.length) % SLIDES.length);

  React.useEffect(() => {
    if (!running) return;
    const id = setTimeout(() => setIndex((index + 1) % SLIDES.length), INTERVAL_MS);
    return () => clearTimeout(id);
  }, [index, running]);

  return (
    <section
      aria-roledescription="carousel"
      aria-label={t("label")}
      className="flex min-w-0 flex-col gap-4"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      // Keyboard focus pauses; a mouse click on a control should not leave it paused.
      onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setFocused(false)}
    >
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-lg">
        <div aria-hidden="true" className="flex items-center gap-1.5 border-b border-border bg-muted px-3 py-2.5">
          <span className="size-2.5 rounded-full bg-status-todo-bar" />
          <span className="size-2.5 rounded-full bg-status-progress-bar" />
          <span className="size-2.5 rounded-full bg-status-done-bar" />
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)]" aria-live={running ? "off" : "polite"}>
          {SLIDES.map(({ key, Screen }, i) => (
            // biome-ignore lint/a11y/useSemanticElements: the carousel pattern uses a labelled group per slide
            <div
              key={key}
              role="group"
              aria-roledescription="slide"
              aria-label={t("position", { current: i + 1, total: SLIDES.length })}
              inert={i !== index}
              className={cn(
                "col-start-1 row-start-1 flex min-w-0 flex-col gap-4 p-4 transition-[opacity,visibility] duration-500 motion-reduce:transition-none md:p-6",
                i !== index && "invisible opacity-0",
              )}
            >
              <h2 className="text-lg font-semibold md:text-xl">{t(`slides.${key}`)}</h2>
              <div aria-hidden="true" className="min-w-0">
                <Screen active={i === index} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-center gap-2">
        <Button variant="secondary" size="sm" aria-label={t("previous")} onClick={() => go(index - 1)}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <div className="flex items-center">
          {SLIDES.map(({ key }, i) => (
            <button
              key={key}
              type="button"
              aria-label={t(`slides.${key}`)}
              aria-current={i === index}
              onClick={() => go(i)}
              className="group flex h-8 items-center rounded-md px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <span
                className={cn(
                  "h-2 rounded-full transition-all motion-reduce:transition-none",
                  i === index ? "w-7 bg-primary" : "w-2 bg-border-strong group-hover:bg-primary/60",
                )}
              />
            </button>
          ))}
        </div>
        <Button variant="secondary" size="sm" aria-label={t("next")} onClick={() => go(index + 1)}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="sm" className="motion-reduce:hidden" aria-label={t(paused ? "play" : "pause")} onClick={togglePaused}>
          {paused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
        </Button>
      </div>
    </section>
  );
}
