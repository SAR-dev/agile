"use client";

import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { useStory } from "./motion";
import { Container } from "./sections";
import { SCENES } from "./story-scenes";

/**
 * The landing page story. Every section has the same shape: a heading that says what you can do, an animated
 * scene, and three short captions that light up as the scene reaches them.
 */
const CARDS = ["one", "two", "three"] as const;
const IDS = ["ai", "tickets", "planning", "sprints", "git", "day-plan", "team", "wiki", "discussions", "automation", "files"] as const;
/** Sections that also name the chore that goes away. */
const WITH_BEFORE: readonly string[] = ["tickets", "planning", "team", "discussions"];

function StorySection({ id, index }: { id: (typeof IDS)[number]; index: number }) {
  const t = useTranslations("landing");
  const { scene: Scene, last, marks, ms = 800 }: (typeof SCENES)[typeof id] & { ms?: number } = SCENES[id];
  const { ref, step, run } = useStory(last, ms);
  const current = step >= marks[1] ? 2 : step >= marks[0] ? 1 : 0;
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-4 border-b border-border", index % 2 === 0 && "bg-muted")}>
      <Container className="grid grid-cols-1 items-center gap-8 py-12 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12 md:py-16">
        <div className={cn("flex min-w-0 flex-col gap-3", index % 2 === 1 && "md:order-2")}>
          <h2 id={`${id}-title`} className="text-2xl font-semibold tracking-tight md:text-[32px] md:leading-tight">
            {t(`story.${id}.title`)}
          </h2>
          <p className="text-base text-muted-foreground">{t(`story.${id}.description`)}</p>
          {WITH_BEFORE.includes(id) ? <p className="text-sm text-muted-foreground">{t(`story.${id}.before`)}</p> : null}
          <ol className="mt-2 flex flex-col gap-1">
            {CARDS.map((card, i) => (
              <li
                key={card}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-300",
                  i === current ? "bg-primary-subtle text-primary-strong" : "text-muted-foreground",
                )}
              >
                <span aria-hidden="true" className="tabular-nums">
                  {i + 1}
                </span>
                {t(`story.${id}.cards.${card}.title`)}
              </li>
            ))}
          </ol>
        </div>
        <div
          ref={ref}
          aria-hidden="true"
          className="flex min-h-80 min-w-0 flex-col justify-center gap-3 overflow-hidden rounded-xl border border-border bg-background p-4 md:p-6"
        >
          <Scene key={run} step={step} />
        </div>
      </Container>
    </section>
  );
}

export function Story() {
  return IDS.map((id, index) => <StorySection key={id} id={id} index={index} />);
}
