"use client";

import { FileText, Paperclip, Sparkles, Ticket } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { cn } from "@/lib/utils";
import { useStory } from "./motion";
import { MOVE, show } from "./scenes/parts";
import { Container } from "./sections";

const MODES = [
  { key: "context", chips: ["one", "two", "three"], Icon: Ticket },
  { key: "reference", chips: ["one", "two"], Icon: FileText },
  { key: "files", chips: ["one"], Icon: Paperclip },
  { key: "draft", chips: ["one"], Icon: Sparkles },
] as const;
type Mode = (typeof MODES)[number];

/** Steps: 1 question, 2 context, 3 to 8 the reply arrives, 9 the action. */
const LAST = 9;
const CHUNKS = 6;

/** One scripted exchange. No model is called: the text is sample content. */
function Exchange({ mode, onDone }: { mode: Mode; onDone: () => void }) {
  const t = useTranslations("landing.aiDemo");
  const { ref, step, run } = useStory(LAST, 450);
  React.useEffect(() => {
    if (run > 0) onDone();
  }, [run, onDone]);

  const { key, chips, Icon } = mode;
  const reply = t(`modes.${key}.reply`);
  // Cut by characters so Japanese streams too. The hidden rest keeps the height steady.
  const cut = Math.ceil((reply.length * Math.min(Math.max(step - 2, 0), CHUNKS)) / CHUNKS);

  return (
    <div ref={ref} aria-hidden="true" className="flex min-h-96 flex-col gap-4 p-4 md:p-6">
      <p
        className={cn(
          "max-w-[85%] self-end rounded-xl rounded-br-none bg-primary px-4 py-2 text-sm text-primary-foreground",
          show(step >= 1),
        )}
      >
        {t(`modes.${key}.question`)}
      </p>
      <ul className={cn("flex flex-wrap justify-end gap-2", show(step >= 2))}>
        {chips.map((chip) => (
          <li key={chip} className="flex items-center gap-1.5 rounded-md border border-border bg-muted px-2 py-1 text-xs">
            <Icon className="size-3.5 text-primary" />
            {t(`modes.${key}.chips.${chip}`)}
          </li>
        ))}
      </ul>
      <div className={cn("flex gap-3", show(step >= 3))}>
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary-strong">
          <Sparkles className="size-4" />
        </span>
        <p className="min-w-0 text-sm leading-relaxed whitespace-pre-line">
          {reply.slice(0, cut)}
          <span className="invisible">{reply.slice(cut)}</span>
        </p>
      </div>
      <span className={cn("ml-11 w-fit rounded-md border border-border px-3 py-1 text-xs font-medium", MOVE, step < LAST && "opacity-0")}>
        {t(`modes.${key}.action`)}
      </span>
    </div>
  );
}

/** The AI section: tours the four uses on its own until the visitor picks one. */
export function AiDemo() {
  const t = useTranslations("landing.aiDemo");
  const [{ index }, setState] = React.useState({ index: 0, picked: false });
  const next = React.useCallback(() => {
    setState((s) => (s.picked ? s : { ...s, index: (s.index + 1) % MODES.length }));
  }, []);
  const mode = MODES[index] ?? MODES[0];

  return (
    <section id="ai" aria-labelledby="ai-title" className="scroll-mt-4 border-b border-border bg-primary-subtle">
      <Container className="grid grid-cols-1 gap-10 py-16 md:py-24 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <h2 id="ai-title" className="text-[32px] leading-tight font-semibold tracking-tight md:text-[40px]">
            {t("title")}
          </h2>
          <p className="text-lg text-muted-foreground">{t("description")}</p>
          <div className="flex flex-col gap-2">
            {MODES.map(({ key, Icon }, i) => (
              <button
                key={key}
                type="button"
                aria-pressed={i === index}
                onClick={() => setState({ index: i, picked: true })}
                className={cn(
                  "flex items-start gap-3 rounded-lg border p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                  i === index ? "border-primary bg-card" : "border-transparent hover:bg-card",
                )}
              >
                <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold">{t(`modes.${key}.title`)}</span>
                  <span className="text-sm text-muted-foreground">{t(`modes.${key}.body`)}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-col self-center overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          <p className="border-b border-border px-4 py-3 text-sm font-semibold">{t("assistant")}</p>
          <Exchange key={mode.key} mode={mode} onDone={next} />
          <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">{t("footnote")}</p>
        </div>
      </Container>
    </section>
  );
}
