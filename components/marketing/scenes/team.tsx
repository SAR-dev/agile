"use client";

import { Check, ChevronRight, GitBranch, GitMerge, GitPullRequest, Lock, Pin } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { BOX, Chat, MOVE, PEOPLE, type Scene, Status, Swap, show, Ticket, Verdict } from "./parts";

const BRANCH = "aiko/DEMO-21-uploads";
const COMMAND = `$ git checkout -b ${BRANCH}`;
const EXPORT_FORMAT = "CSV";

/** 0 a manager asks, 1-2 branch, 3 pushed, 4 pull request, 5 merged, 6 nobody had to reply. */
export const Git: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ts = useTranslations("landing.story.git.scene");
  const merged = step >= 5;
  const Pr = merged ? GitMerge : GitPullRequest;
  return (
    <>
      <Chat who={2} text={ts("question")} />
      <div className={cn("rounded-md bg-lightbox p-3 font-mono text-xs break-all text-lightbox-foreground", show(step >= 1))}>
        {COMMAND}
      </div>
      <div className={cn(BOX, "flex flex-col gap-2 py-3")}>
        <Ticket number={21} type="bug" title={t("sample.retryUploads")} />
        <span className={cn("flex items-center gap-2", show(step >= 3))}>
          <GitBranch className="size-4 shrink-0 text-primary" /> {BRANCH}
        </span>
        <span className={cn("flex items-center gap-2", show(step >= 4))}>
          <Pr className={cn("size-4 shrink-0", merged ? "text-status-done-fg" : "text-status-progress-fg")} />
          {t("meetings.demo.pullRequest")}
          <span className="ml-auto">
            <Lozenge tone={merged ? "done" : "progress"}>{t(merged ? "meetings.demo.merged" : "meetings.demo.open")}</Lozenge>
          </span>
        </span>
      </div>
      <Verdict solved={step >= 6} problem={ts("problem")} result={ts("result")} />
    </>
  );
};

/** 0 an empty report at the end of the day, 1-4 the timer runs, 5-6 the report fills itself, 7 export. */
export const DayPlan: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ts = useTranslations("landing.story.day-plan.scene");
  const running = step >= 2 && step < 5;
  const time = ["0m", "0m", "1m", "35m", "1h 20m"][step] ?? "1h 20m";
  return (
    <>
      <div className={cn(BOX, "flex items-center gap-2", show(step >= 1))}>
        <Ticket number={3} title={t("sample.handbook")} />
        <span className="ml-auto font-semibold tabular-nums">{time}</span>
        <span
          className={cn(
            "rounded-md border border-border px-2 py-1 font-medium",
            running && "border-primary bg-primary text-primary-foreground",
          )}
        >
          {running ? ts("stop") : t("day-plan.demo.start")}
        </span>
      </div>
      <div className={cn(BOX, "flex flex-col gap-2 py-3")}>
        <span className="flex items-center justify-between text-sm font-semibold">
          {ts("report")}
          <span className={cn("rounded-md border border-border px-2 py-0.5 text-xs font-medium", show(step >= 7))}>{EXPORT_FORMAT}</span>
        </span>
        <Swap
          on={step >= 5}
          from={<p className="rounded-md border border-dashed border-border p-2 text-muted-foreground">{ts("blank")}</p>}
          to={
            <div className="flex flex-col gap-2">
              {(
                [
                  [t("sample.handbook"), "1h 20m", 80],
                  [t("day-plan.demo.meeting"), "30m", 30],
                ] as const
              ).map(([label, value, width]) => (
                <span key={label} className="grid grid-cols-[40%_1fr_auto] items-center gap-2">
                  <span className="truncate">{label}</span>
                  <span className={cn(MOVE, "h-2 rounded-full bg-primary/70")} style={{ width: `${step >= 6 ? width : 0}%` }} />
                  <span className="tabular-nums">{value}</span>
                </span>
              ))}
            </div>
          }
        />
      </div>
      <Verdict solved={step >= 6} problem={ts("problem")} result={ts("result")} />
    </>
  );
};

const DAYS = [
  [
    [4, 30, "dragBacklog"],
    [46, 40, "exportReport"],
  ],
  [
    [14, 46, "retryUploads"],
    [66, 26, "setupGuide"],
  ],
  [
    [8, 24, "handbook"],
    [40, 34, "onboarding"],
  ],
] as const;

/** 0 three "any update?" messages, 1-3 each day appears and answers one, 4 private items stay off. */
export const Team: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ts = useTranslations("landing.story.team.scene");
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {PEOPLE.map((name, i) => (
          <span key={name} className={cn(BOX, MOVE, "flex items-center gap-1.5", step > i && "text-muted-foreground opacity-50")}>
            <span className={cn(step > i && "line-through")}>{ts("ask", { name: name.split(" ")[0] ?? name })}</span>
            <Check className={cn("size-3.5 text-status-done-fg", step <= i && "invisible")} />
          </span>
        ))}
      </div>
      <div className={cn(BOX, "flex flex-col gap-3 py-3")}>
        {DAYS.map((blocks, row) => (
          <div key={PEOPLE[row]} className="flex items-center gap-2">
            <UserAvatar name={PEOPLE[row] ?? ""} />
            <span className="relative h-9 flex-1 rounded-md bg-muted">
              {blocks.map(([left, width, key]) => (
                <span
                  key={key}
                  className={cn(
                    MOVE,
                    "absolute inset-y-1 truncate rounded-sm bg-primary-subtle px-1 text-[11px] leading-7 text-primary-strong",
                  )}
                  style={{ left: `${left}%`, width: step > row ? `${width}%` : 0, opacity: step > row ? 1 : 0 }}
                >
                  {t(`sample.${key}`)}
                </span>
              ))}
            </span>
          </div>
        ))}
        <span className={cn("flex items-center justify-end gap-1.5 text-muted-foreground", show(step >= 4))}>
          <Lock className="size-3.5" /> {ts("hidden")}
        </span>
      </div>
      <Verdict solved={step >= 3} problem={ts("problem")} result={ts("result")} />
    </>
  );
};

/** Folds its content away without leaving a gap behind. */
function Fold({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <div className={cn(MOVE, "grid shrink-0", open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
      <div className="min-h-0 overflow-hidden">
        <div className="pb-2">{children}</div>
      </div>
    </div>
  );
}

/** One thread on one line. `action` shows the button being pressed; `note` is the line under a closed thread. */
function Thread({ who, text, action, note }: { who: number; text: string; action?: string | false; note?: React.ReactNode }) {
  return (
    <div className={cn(BOX, note ? "bg-muted text-muted-foreground" : null)}>
      <span className="flex h-6 items-center gap-2">
        <UserAvatar name={PEOPLE[who] ?? ""} />
        <span className="min-w-0 flex-1 truncate">{text}</span>
        {action ? (
          <span className="shrink-0 rounded-md border border-primary bg-primary px-2 py-0.5 font-medium text-primary-foreground">
            {action}
          </span>
        ) : null}
      </span>
      {note}
    </div>
  );
}

/** A long thread: the decision is pinned, finished threads are closed, shown once more, and folded away. */
export const Discussions: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ts = useTranslations("landing.story.discussions.scene");
  const ti = useTranslations("tickets");
  const pinned = step >= 2;
  const folded = step >= 4;
  const expanded = step === 5;
  const decision = ts("decision");
  const finished = [
    [0, ts("finishedOne")],
    [1, ts("finishedTwo")],
  ] as const;
  return (
    <>
      <Verdict solved={pinned} problem={ts("problem")} result={ts("result")} />
      {/* One fixed height, so the page does not move as threads fold. */}
      <div className="flex h-80 flex-col">
        <div className="flex items-center justify-between gap-2 pb-3 text-xs font-medium">
          <Ticket number={8} title={t("sample.dragBacklog")} />
          <Status at={1} />
        </div>
        <Fold open={pinned}>
          <div className="flex flex-col gap-1 rounded-lg bg-primary-subtle p-2">
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Pin className="size-3.5 shrink-0 text-primary-strong" />
              <span className="mr-1 font-medium text-primary-strong">{ti("pinnedLabel")}</span>
              <span className="truncate">{ti("pinnedBy", { name: PEOPLE[0] })}</span>
            </span>
            <Thread who={2} text={decision} />
          </div>
        </Fold>
        <Fold open={!pinned}>
          <Thread who={2} text={decision} action={step === 1 && ti("pinComment")} />
        </Fold>
        <Fold open>
          <Thread who={1} text={ts("openQuestion")} />
        </Fold>
        {finished.map(([who, text]) => (
          <Fold key={who} open={!folded}>
            <Thread who={who} text={text} action={step === 3 && ti("closeThread")} />
          </Fold>
        ))}
        <Fold open={folded}>
          <span className="flex items-center gap-1 border-t border-border pt-2 text-xs text-muted-foreground">
            <ChevronRight className={cn(MOVE, "size-3.5", expanded && "rotate-90")} />
            {ti("closedThreadsCount", { count: finished.length })}
          </span>
        </Fold>
        {finished.map(([who, text]) => (
          <Fold key={who} open={expanded}>
            <Thread
              who={who}
              text={text}
              note={
                <span className="flex items-center gap-1 pt-1">
                  <Check className="size-3.5 shrink-0" />
                  <span className="truncate">{ti("closedBy", { name: PEOPLE[1] })}</span>
                </span>
              }
            />
          </Fold>
        ))}
      </div>
    </>
  );
};
