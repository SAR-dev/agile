"use client";

import { motion } from "motion/react";
import * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { usePrefersReducedMotion } from "./motion";

export type FeatureTab = {
  id: string;
  label: string;
  /** The live demo; kept in the tab so callers can compose it from real components. */
  demo: React.ReactNode;
  /** Benefit line shown above the demo (rich text with <mark>). */
  benefit?: React.ReactNode;
  /** Optional second line under the benefit (rich text with <mark>). */
  detail?: React.ReactNode;
  /** Rendered under the demo inside the same frame (e.g. a chart picker). */
  extra?: React.ReactNode;
};

type Props = {
  /** Unique per instance: keys the sliding indicator's shared layout. */
  layoutId: string;
  tabs: FeatureTab[];
  /** `underline` for the outer level, `pill` for the inner one. */
  variant?: "underline" | "pill";
  /**
   * Whether the demo frame is inert (read-only). False only for an outer level
   * whose demos are themselves switchers: the nested switcher must stay usable,
   * and the inner level still makes its own demos inert.
   */
  frameInert?: boolean;
  className?: string;
};

/**
 * The landing page's tabbed feature demos. Radix Tabs carries the keyboard
 * behaviour (arrow keys, Home/End); motion draws the sliding indicator and the
 * 12 px directional demo swap. There is no auto-advance: it would interrupt
 * someone using a demo. Demos mount only when their tab is first shown, so a
 * visitor pays for the demos they open (the real components are not light).
 * With reduced motion everything switches instantly.
 */
export function FeatureTabs({ layoutId, tabs, variant = "underline", frameInert = true, className }: Props) {
  const [active, setActive] = React.useState(tabs[0]?.id ?? "");
  const [visited, setVisited] = React.useState<ReadonlySet<string>>(() => new Set([tabs[0]?.id ?? ""]));
  const reduced = usePrefersReducedMotion();
  const index = tabs.findIndex((tab) => tab.id === active);
  const previousIndex = React.useRef(index);
  // Direction of travel, read while switching (1 = later tab, -1 = earlier).
  const direction = index >= previousIndex.current ? 1 : -1;
  const current = tabs[index];

  const onValueChange = (value: string) => {
    previousIndex.current = index;
    setActive(value);
    setVisited((seen) => (seen.has(value) ? seen : new Set([...seen, value])));
  };

  return (
    <Tabs value={active} onValueChange={onValueChange} className={cn("flex flex-col gap-4", className)}>
      <TabsList
        aria-label={tabs.map((tab) => tab.label).join(" / ")}
        className={cn(
          variant === "underline"
            ? "h-auto w-full gap-1 overflow-x-auto overflow-y-hidden border-b-0 shadow-[inset_0_-1px_0_var(--border)]"
            : "h-auto w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-border bg-muted p-0.5",
        )}
      >
        {tabs.map((tab) => {
          const selected = tab.id === active;
          return (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              className={cn(
                "relative shrink-0 whitespace-nowrap focus-visible:underline focus-visible:underline-offset-4 focus-visible:ring-0",
                variant === "underline"
                  ? "mb-0 h-9 border-b-0 px-2.5 text-sm"
                  : "h-7 rounded-full border-0 px-3 text-xs data-[state=active]:text-primary-strong",
              )}
            >
              {selected ? (
                <motion.span
                  aria-hidden="true"
                  layoutId={`${layoutId}-indicator`}
                  transition={reduced ? { duration: 0 } : { duration: 0.2 }}
                  className={cn(
                    "absolute inset-0",
                    variant === "underline" ? "top-auto h-0.5 w-full rounded-full bg-primary" : "rounded-full bg-card shadow-xs",
                  )}
                />
              ) : null}
              <span className="relative">{tab.label}</span>
            </TabsTrigger>
          );
        })}
      </TabsList>

      {current?.benefit || current?.detail ? (
        <div className="flex flex-col gap-1 text-sm text-muted-foreground">
          {current.benefit ? <p className="text-balance">{current.benefit}</p> : null}
          {current.detail ? <p className="text-balance">{current.detail}</p> : null}
        </div>
      ) : null}

      <motion.div layout={!reduced} transition={reduced ? { duration: 0 } : { duration: 0.25 }} className="relative">
        {tabs.map((tab) => (
          <TabsContent key={tab.id} value={tab.id} forceMount className="m-0 outline-none data-[state=inactive]:hidden">
            {visited.has(tab.id) ? (
              <motion.div
                custom={direction}
                variants={{
                  enter: (dir: number) => ({ opacity: 0, x: dir * 12 }),
                  center: { opacity: 1, x: 0 },
                }}
                initial="enter"
                animate="center"
                transition={reduced ? { duration: 0 } : { duration: 0.25 }}
                className="flex flex-col gap-3"
              >
                {/* Read-only by design: every demo is for looking, not for using.
                    `inert` removes the whole demo from the tab order (and from
                    pointer and keyboard interaction), and nothing in it can be selected. */}
                <div inert={frameInert} className="overflow-hidden rounded-lg border border-border bg-card p-4 select-none">
                  {tab.demo}
                </div>
                {tab.extra}
              </motion.div>
            ) : null}
          </TabsContent>
        ))}
      </motion.div>
    </Tabs>
  );
}
