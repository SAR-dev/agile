"use client";

import { Command, Search } from "lucide-react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";

const SHORTCUTS = [
  { keys: ["⌘K"], key: "search" },
  { keys: ["C"], key: "createIssue" },
  { keys: ["G", "B"], key: "goToBoard" },
  { keys: ["G", "I"], key: "goToIssues" },
  { keys: ["G", "W"], key: "goToWiki" },
] as const;

type ShortcutKey = (typeof SHORTCUTS)[number]["key"];

const GO: Record<string, ShortcutKey> = { b: "goToBoard", i: "goToIssues", w: "goToWiki" };
const BAR = "h-2 rounded-full bg-border";

/** Tiny sketches of where each shortcut takes you. */
function Sketch({ name }: { name: ShortcutKey }) {
  if (name === "search")
    return (
      <div className="flex flex-col gap-2">
        <span className="flex h-7 items-center rounded-md border border-primary/40 px-2">
          <Search className="size-3.5 text-primary" />
        </span>
        <span className={cn(BAR, "w-3/4")} />
        <span className={cn(BAR, "w-1/2")} />
      </div>
    );
  if (name === "createIssue")
    return (
      <div className="mx-auto flex w-3/4 flex-col gap-2 rounded-lg border border-border p-2 shadow-sm">
        <span className={cn(BAR, "w-1/2 bg-foreground/70")} />
        <span className={BAR} />
        <span className="h-4 w-12 self-end rounded-md bg-primary" />
      </div>
    );
  if (name === "goToBoard")
    return (
      <div className="grid grid-cols-3 gap-2">
        {["border-status-todo-bar", "border-status-progress-bar", "border-status-done-bar"].map((bar) => (
          <span key={bar} className={cn("flex flex-col gap-1.5 border-t-[3px] pt-1.5", bar)}>
            <span className="h-6 rounded-md border border-border" />
            <span className="h-6 rounded-md border border-border" />
          </span>
        ))}
      </div>
    );
  if (name === "goToIssues")
    return (
      <div className="flex flex-col gap-1.5">
        {(["story", "bug", "task"] as const).map((type, i) => (
          <span key={type} className="flex items-center gap-2">
            <TypeDot type={type} />
            <IssueKey projectKey="DEMO" number={8 + i} />
            <span className={cn(BAR, "flex-1")} />
          </span>
        ))}
      </div>
    );
  return (
    <div className="flex gap-3">
      <span className="flex w-1/3 flex-col gap-2">
        <span className={BAR} />
        <span className={cn(BAR, "ml-2 bg-primary/30")} />
        <span className={cn(BAR, "ml-2")} />
      </span>
      <span className="flex flex-1 flex-col gap-2 rounded-md border border-border p-2">
        <span className={cn(BAR, "w-1/2 bg-foreground/70")} />
        <span className={BAR} />
        <span className={cn(BAR, "w-4/5")} />
      </span>
    </div>
  );
}

/** The shortcuts, live: press one while this section is on screen, or tap it. */
export function Keyboard() {
  const t = useTranslations("landing");
  const ref = React.useRef<HTMLElement>(null);
  const inView = useInView(ref, { amount: 0.5 });
  const reduced = useReducedMotion();
  const pending = React.useRef(false);
  const [result, setResult] = React.useState<ShortcutKey | null>(null);
  const [waiting, setWaiting] = React.useState(false);

  React.useEffect(() => {
    if (!inView) return;
    let timer: ReturnType<typeof setTimeout>;
    const show = (next: ShortcutKey | null, waitingForSecond = false) => {
      pending.current = waitingForSecond;
      setWaiting(waitingForSecond);
      setResult(next);
    };
    const onKey = (event: KeyboardEvent) => {
      const { target } = event;
      if (
        event.repeat ||
        event.altKey ||
        (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']"))
      )
        return;
      const key = event.key.toLowerCase();
      if (event.metaKey || event.ctrlKey) {
        if (key !== "k") return;
        event.preventDefault();
        show("search");
      } else if (pending.current && GO[key]) show(GO[key]);
      else if (key === "c") show("createIssue");
      else if (key === "g") {
        show(null, true);
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (pending.current) show(null);
        }, 1500);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(timer);
      pending.current = false;
      setWaiting(false);
    };
  }, [inView]);

  return (
    <section ref={ref} aria-labelledby="keyboard-title" className="border-b border-border">
      <div className="mx-auto grid w-full max-w-[1120px] grid-cols-1 gap-6 px-5 py-8 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-center md:gap-12">
        <div className="flex flex-col gap-2">
          <h2 id="keyboard-title" className="flex items-center gap-2 text-xl font-semibold">
            <Command className="size-4 text-rail-foreground" aria-hidden="true" />
            {t("keyboard.title")}
          </h2>
          <p className="text-base text-muted-foreground">{t("keyboard.description")}</p>
          <ul className="mt-2 flex flex-wrap gap-1">
            {SHORTCUTS.map(({ keys, key }) => (
              <li key={key}>
                <button
                  type="button"
                  aria-pressed={result === key}
                  onClick={() => {
                    pending.current = false;
                    setWaiting(false);
                    setResult(key);
                  }}
                  className={cn(
                    "flex min-h-9 items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-card focus-visible:ring-2 focus-visible:ring-ring/40",
                    result === key && "bg-card",
                  )}
                >
                  <span className="flex gap-1">
                    {keys.map((k) => (
                      <Kbd
                        key={k}
                        className={cn(
                          "motion-safe:transition-[translate,background-color]",
                          (result === key || (waiting && k === "G")) &&
                            "border-primary bg-primary-subtle text-primary-strong motion-safe:translate-y-0.5",
                        )}
                      >
                        {k}
                      </Kbd>
                    ))}
                  </span>
                  <span className="text-muted-foreground">{t(`keyboard.shortcuts.${key}`)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex h-36 flex-col justify-center rounded-xl border border-border bg-card p-4">
          <p aria-live="polite" className={cn("text-sm font-medium", !result && "text-center text-muted-foreground")}>
            {result ? t(`keyboard.shortcuts.${result}`) : t("keyboard.hint")}
          </p>
          {result ? (
            <motion.div
              key={result}
              aria-hidden="true"
              className="mt-2 h-20"
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <Sketch name={result} />
            </motion.div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
