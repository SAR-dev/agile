"use client";

import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { useLoop } from "./motion";

type SampleKey =
  | "reviewInvite"
  | "exportReport"
  | "dragBacklog"
  | "retryUploads"
  | "codeInput"
  | "connectSmtp"
  | "handbook"
  | "onboarding"
  | "setupGuide"
  | "releases"
  | "searchQuery";

type PreviewCard = {
  number: number;
  titleKey: SampleKey;
  type: IssueType;
  priority: Priority;
  points: number;
  assignee: string;
  blocked?: boolean;
};

const PREVIEW_COLUMNS: { status: "todo" | "in_progress" | "done" | "in_review"; bar: string; cards: PreviewCard[] }[] = [
  {
    status: "todo",
    bar: "border-status-todo-bar",
    cards: [
      { number: 12, titleKey: "reviewInvite" as const, type: "task", priority: "medium", points: 2, assignee: "Aiko Tanaka" },
      { number: 15, titleKey: "exportReport" as const, type: "story", priority: "low", points: 3, assignee: "Sam Lee" },
    ],
  },
  {
    status: "in_progress",
    bar: "border-status-progress-bar",
    cards: [
      { number: 8, titleKey: "dragBacklog" as const, type: "story", priority: "high", points: 5, assignee: "Priya Nair" },
      {
        number: 9,
        titleKey: "retryUploads" as const,
        type: "bug",
        priority: "highest",
        points: 2,
        assignee: "Aiko Tanaka",
        blocked: true,
      },
    ],
  },
  {
    status: "in_review",
    bar: "border-status-progress-bar",
    cards: [{ number: 11, titleKey: "codeInput" as const, type: "story", priority: "medium", points: 3, assignee: "Priya Nair" }],
  },
  {
    status: "done",
    bar: "border-status-done-bar",
    cards: [{ number: 4, titleKey: "connectSmtp" as const, type: "task", priority: "medium", points: 1, assignee: "Sam Lee" }],
  },
];

const MOVING = 15;
/** Where the moving card is at each step of the story. */
const PATH = ["todo", "in_progress", "done"] as const;

/** The one hero moment: an issue travels To do → In progress → Done, and the counts and sprint bar follow it. */
export function BoardPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  const { ref, step, cycle } = useLoop(PATH.length - 1, 1300);
  const at = PATH[step];
  const done = step === PATH.length - 1 ? 16 : 13;
  const moving = PREVIEW_COLUMNS.flatMap((col) => col.cards).find((card) => card.number === MOVING);

  const renderCard = (card: PreviewCard) => (
    <>
      <p className="line-clamp-2 text-sm font-medium">{t(`sample.${card.titleKey}`)}</p>
      <div className="flex items-center gap-2">
        <TypeDot type={card.type} />
        <IssueKey projectKey="DEMO" number={card.number} />
        {card.blocked ? <Lozenge tone="danger">{t("preview.blocked")}</Lozenge> : null}
        <span className="ml-auto flex items-center gap-2">
          <PriorityIcon priority={card.priority} />
          <Lozenge>{card.points}</Lozenge>
          <UserAvatar name={card.assignee} />
        </span>
      </div>
    </>
  );
  const CARD = "relative flex flex-col gap-2 rounded-lg border border-border bg-card p-3";

  return (
    <div className="flex flex-col gap-2">
      {/* Decorative product sketch: the surrounding copy carries the meaning, so hide it from assistive tech. */}
      <div ref={ref} aria-hidden="true" className="rounded-xl border border-border bg-muted p-3 md:p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-base font-semibold">{t("preview.sprintName", { number: 4 })}</span>
          <span className="text-xs text-muted-foreground">{t("preview.sprintMeta")}</span>
          <span className="ml-auto text-xs text-muted-foreground">{t("plan.points", { done, total: 24 })}</span>
          <Lozenge tone="progress">{te("sprintState.active")}</Lozenge>
        </div>
        <div className="mt-2.5 mb-3 h-1.5 overflow-hidden rounded-full bg-border">
          <div
            className="h-full origin-left rounded-full bg-primary transition-transform duration-500"
            style={{ transform: `scaleX(${done / 24})` }}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PREVIEW_COLUMNS.map((col) => {
            const cards = col.cards.filter((card) => card.number !== MOVING);
            const onPath = (PATH as readonly string[]).includes(col.status);
            const here = col.status === at;
            return (
              <div
                key={col.status}
                className={cn("flex-col gap-2.5 border-t-[3px] pt-2", col.status === "in_review" ? "hidden sm:flex" : "flex", col.bar)}
              >
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold">{te(`issueStatus.${col.status}`)}</span>
                  <span className="text-muted-foreground">{cards.length + (here ? 1 : 0)}</span>
                </div>
                {cards.map((card) => (
                  <div key={card.number} className={CARD}>
                    {renderCard(card)}
                  </div>
                ))}
                {/* Every stop keeps room for the moving card, so the board never changes height. */}
                {onPath && moving ? (
                  here ? (
                    // A new id each cycle: the card fades in at To do instead of sliding backwards from Done.
                    <motion.div
                      key={cycle}
                      layoutId={`hero-${cycle}`}
                      data-card="hero"
                      initial={cycle ? { opacity: 0 } : false}
                      animate={{ opacity: 1 }}
                      transition={{ type: "spring", duration: 0.7, bounce: 0.15 }}
                      className={cn(CARD, "z-10 border-primary/40 shadow-sm")}
                    >
                      {renderCard(moving)}
                    </motion.div>
                  ) : (
                    <div className={cn(CARD, "invisible")}>{renderCard(moving)}</div>
                  )
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
