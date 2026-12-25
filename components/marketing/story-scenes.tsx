"use client";

import {
  Check,
  ChevronRight,
  FileImage,
  FileText,
  FileVideo,
  GitBranch,
  GitMerge,
  GitPullRequest,
  Lock,
  MousePointer2,
  Pin,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

/**
 * One animated scene per landing story. Each is a pure function of `step`, so `useStory` can play it and
 * reduced motion can show the finished state. Decorative: the captions beside a scene carry the meaning.
 */
const BOX = "rounded-md border border-border bg-card px-3 py-2 text-xs";
const MOVE = "transition-all duration-700 ease-in-out";
const show = (on: boolean) => cn(MOVE, on ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0");
const PEOPLE = ["Aiko Tanaka", "Sam Lee", "Priya Nair"] as const;
const BRANCH = "aiko/DEMO-8-backlog";
const PUSH = "$ git push";
const EXPORT_FORMAT = "CSV";
const DOC_NAME = "onboarding.md";

type Scene = (props: { step: number }) => React.ReactNode;

function Ticket({ number, title, type = "story" }: { number: number; title: string; type?: "story" | "task" | "bug" }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <TypeDot type={type} />
      <TicketKey projectKey="DEMO" number={number} />
      <span className="truncate">{title}</span>
    </span>
  );
}

function Status({ at }: { at: number }) {
  const te = useTranslations("enums");
  const [tone, key] = (
    [
      ["todo", "todo"],
      ["progress", "in_progress"],
      ["done", "done"],
    ] as const
  )[at] ?? ["done", "done"];
  return <Lozenge tone={tone}>{te(`ticketStatus.${key}`)}</Lozenge>;
}

/** Three columns with one card that slides between them. */
function Board({ at, card }: { at: number; card: React.ReactNode }) {
  const te = useTranslations("enums");
  return (
    <div className="relative grid h-36 grid-cols-3 gap-2">
      {(["todo", "in_progress", "done"] as const).map((key) => (
        <div key={key} className="rounded-md bg-card/60 p-2 text-[11px] font-medium text-muted-foreground">
          {te(`ticketStatus.${key}`)}
        </div>
      ))}
      <div className={cn(MOVE, "absolute top-9 w-[30%]")} style={{ left: `${1.5 + at * 33.5}%` }}>
        <div className={cn(BOX, "flex flex-col gap-2 shadow-md")}>{card}</div>
      </div>
    </div>
  );
}

/** 0 message arrives, 1 ticket waits, 2 accept, 3 owner and priority, 4 in progress, 5 done. */
const Tickets: Scene = ({ step }) => {
  const t = useTranslations("landing");
  return (
    <>
      <div className={cn(BOX, "w-4/5 rounded-bl-none", show(step >= 0))}>{t("story.scene.request")}</div>
      <div className={cn(BOX, "flex flex-col gap-3 py-3", show(step >= 1))}>
        <Ticket number={21} type="bug" title={t("sample.retryUploads")} />
        <div className="flex h-7 items-center gap-2">
          {step < 3 ? (
            <span
              className={cn(
                "rounded-md border border-border px-3 py-1 font-medium",
                step === 2 && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {t("triage.accept")}
            </span>
          ) : (
            <>
              <UserAvatar name={PEOPLE[1]} />
              <span>{PEOPLE[1]}</span>
              <Lozenge tone="neutral">{t("story.scene.high")}</Lozenge>
              <span className="ml-auto">
                <Status at={step - 3} />
              </span>
            </>
          )}
        </div>
      </div>
    </>
  );
};

/** A bar is dragged later; the dependent bar and the release date follow. */
const Planning: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const moved = step >= 3;
  const rows = [
    { key: "dragBacklog", left: 4, width: 30 },
    { key: "retryUploads", left: moved ? 42 : 26, width: 26 },
    { key: "exportReport", left: moved ? 68 : 52, width: 22 },
  ] as const;
  return (
    <div className={cn(BOX, "flex flex-col gap-4 py-4")}>
      {rows.map(({ key, left, width }, i) => (
        <div key={key} className="grid grid-cols-[34%_1fr] items-center gap-2">
          <span className="truncate">{t(`sample.${key}`)}</span>
          <span className="relative h-6">
            <span
              className={cn(
                MOVE,
                "absolute inset-y-0 rounded-md bg-primary/70",
                step < i && "opacity-0",
                i === 1 && step === 2 && "ring-2 ring-primary",
              )}
              style={{ left: `${left}%`, width: `${width}%` }}
            />
            {i === 1 ? (
              <MousePointer2
                className={cn(MOVE, "absolute top-3 size-4 fill-foreground text-card", (step < 2 || step > 4) && "opacity-0")}
                style={{ left: `${left + width / 2}%` }}
              />
            ) : null}
          </span>
        </div>
      ))}
      <div className="flex items-center justify-between border-t border-border pt-3">
        <span className="font-medium">{t("story.scene.release")}</span>
        <span className={cn(MOVE, "rounded-md px-2 py-1 font-semibold", step >= 4 ? "bg-primary text-primary-foreground" : "bg-muted")}>
          {t(step >= 4 ? "story.scene.dateNew" : "story.scene.dateOld")}
        </span>
      </div>
    </div>
  );
};

/** A card crosses the board while the burndown draws. */
const Sprints: Scene = ({ step }) => {
  const t = useTranslations("landing");
  return (
    <>
      <Board at={step >= 4 ? 2 : step >= 2 ? 1 : 0} card={<Ticket number={8} title={t("sample.dragBacklog")} />} />
      <div className={cn(BOX, "relative h-32")}>
        <svg aria-hidden="true" viewBox="0 0 200 100" preserveAspectRatio="none" className="size-full fill-none">
          <path d="M0 8 L200 92" className="stroke-muted-foreground/50" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <path
            d="M0 8 H40 V26 H75 V20 H110 V52 H150 V66 H200 V88"
            className={cn("stroke-primary", MOVE)}
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
            style={{ clipPath: `inset(0 ${100 - Math.min(step, 5) * 20}% 0 0)` }}
          />
        </svg>
      </div>
    </>
  );
};

/** The command types itself, then branch, commit and pull request land on the ticket. */
const Git: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const command = `git checkout -b ${BRANCH}`;
  const merged = step >= 6;
  const Pr = merged ? GitMerge : GitPullRequest;
  return (
    <>
      <div className="min-h-14 rounded-md bg-lightbox p-3 font-mono text-xs break-all text-lightbox-foreground">
        $ {command.slice(0, step >= 2 ? command.length : step * 18)}
        {step >= 3 ? <div className="opacity-70">{PUSH}</div> : null}
      </div>
      <div className={cn(BOX, "flex flex-col gap-2 py-3")}>
        <Ticket number={8} title={t("sample.dragBacklog")} />
        <span className={cn("flex items-center gap-2", show(step >= 4))}>
          <GitBranch className="size-4 text-primary" /> {BRANCH}
        </span>
        <span className={cn("flex items-center gap-2", show(step >= 5))}>
          <Pr className={cn("size-4", merged ? "text-status-done-fg" : "text-status-progress-fg")} />
          {t("meetings.demo.pullRequest")}
          <span className="ml-auto">
            <Lozenge tone={merged ? "done" : "progress"}>{t(merged ? "meetings.demo.merged" : "meetings.demo.open")}</Lozenge>
          </span>
        </span>
      </div>
    </>
  );
};

/** Add a task, run its timer, and the report fills in. */
const DayPlan: Scene = ({ step }) => {
  const t = useTranslations("landing");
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
          {running ? t("story.scene.stop") : t("day-plan.demo.start")}
        </span>
      </div>
      <div className={cn(BOX, "flex items-center gap-2")}>
        <Ticket number={12} type="task" title={t("sample.setupGuide")} />
      </div>
      <div className={cn(BOX, "flex flex-col gap-2 border-2 border-primary py-3", show(step >= 5))}>
        <span className="text-sm font-semibold">{t("story.scene.report")}</span>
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
        <span className={cn("w-fit self-end rounded-md border border-border px-2 py-1 font-medium", show(step >= 7))}>{EXPORT_FORMAT}</span>
      </div>
    </>
  );
};

/** Three days fill in on one timeline; a hidden item stays off it. */
const Team: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const days = [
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
  return (
    <div className={cn(BOX, "flex flex-col gap-3 py-4")}>
      {days.map((blocks, row) => (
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
        <Lock className="size-3.5" /> {t("story.scene.hidden")}
      </span>
    </div>
  );
};

/** Two drafts edit different lines; both arrive in the published page. */
const Wiki: Scene = ({ step }) => {
  const line = "h-2 rounded-full";
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {[0, 1].map((who) => (
          <div key={who} className={cn(BOX, "flex flex-col gap-2 py-3")}>
            <span className="flex items-center gap-2">
              <UserAvatar name={PEOPLE[who] ?? ""} /> {PEOPLE[who]}
            </span>
            {[0, 1, 2].map((n) => (
              <span
                key={n}
                className={cn(MOVE, line, n === who * 2 && step >= 1 + who ? (who ? "bg-status-done-bar" : "bg-primary") : "bg-border")}
              />
            ))}
          </div>
        ))}
      </div>
      <GitMerge className={cn("mx-auto size-6 text-primary", show(step >= 3))} />
      <div className={cn(BOX, "flex flex-col gap-3 py-4", step >= 4 && "border-2 border-primary")}>
        <span className="flex items-center justify-between font-mono">
          {DOC_NAME} <Lozenge tone="neutral">{step >= 4 ? "v5" : "v4"}</Lozenge>
        </span>
        <span className={cn(MOVE, line, step >= 4 ? "bg-primary" : "bg-border")} />
        <span className={cn(line, "w-4/5 bg-border")} />
        <span className={cn(MOVE, line, step >= 5 ? "bg-status-done-bar" : "bg-border")} />
      </div>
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

/** The decision is pinned, two finished threads are closed, shown once more, and folded away. */
const Discussions: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ti = useTranslations("tickets");
  const pinned = step >= 2;
  const folded = step >= 4;
  const expanded = step === 5;
  const decision = t("story.scene.decision");
  const finished = [
    [0, t("story.scene.finishedOne")],
    [1, t("story.scene.finishedTwo")],
  ] as const;
  return (
    // One fixed height, so the page does not move as threads fold.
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
        <Thread who={1} text={t("story.scene.openQuestion")} />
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
  );
};

/** A rule fires and the card moves on its own. */
const Automation: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const at = step >= 5 ? 2 : step >= 2 ? 1 : 0;
  return (
    <>
      {(
        [
          [GitPullRequest, "opened", step >= 1],
          [GitMerge, "merged", step >= 4],
        ] as const
      ).map(([Icon, key, on]) => (
        <div key={key} className={cn(BOX, MOVE, "flex items-center gap-2", on ? "border-primary bg-primary-subtle" : "opacity-50")}>
          <Icon className="size-4" /> {t(`story.scene.${key}`)}
          <Zap className={cn("ml-auto size-4 text-primary", !on && "opacity-0")} />
        </div>
      ))}
      <Board at={at} card={<Ticket number={8} title={t("sample.dragBacklog")} />} />
    </>
  );
};

/** Each upload is scanned, then images and video shrink. */
const Files: Scene = ({ step }) => (
  <>
    {(
      [
        [FileText, "spec.pdf", 100],
        [FileImage, "screenshot.png", 40],
        [FileVideo, "demo.mp4", 55],
      ] as const
    ).map(([Icon, name, size], i) => (
      <div key={name} className={cn(BOX, "flex flex-col gap-2 py-3", show(step >= 1))}>
        <span className="flex items-center gap-2">
          <Icon className="size-4 text-primary" /> {name}
          <ShieldCheck className={cn(MOVE, "ml-auto size-5 text-status-done-fg", step < 2 + i && "scale-50 opacity-0")} />
        </span>
        <span className="h-2.5 rounded-full bg-muted">
          <span
            className={cn(MOVE, "block h-full rounded-full bg-primary/70")}
            style={{ width: `${step >= (i === 2 ? 6 : 5) ? size : 100}%` }}
          />
        </span>
        {size < 100 ? <Check className={cn("size-3.5 self-end text-primary", show(step >= (i === 2 ? 6 : 5)))} /> : null}
      </div>
    ))}
  </>
);

/** `marks` are the steps at which the second and third caption light up; `ms` slows a scene whose steps need reading. */
const PROVIDERS = ["OpenAI", "OpenRouter", "Ollama", "LM Studio", "vLLM"] as const;

/** 0-2 the choice moves between servers, 3 connected, 4 draft requested, 5 draft written. */
const Ai: Scene = ({ step }) => {
  const t = useTranslations("landing.story.ai.scene");
  const picked = Math.min(step, 2);
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {PROVIDERS.map((name, i) => (
          <span key={name} className={cn(BOX, MOVE, i === picked && "border-primary bg-primary-subtle text-primary-strong")}>
            {name}
          </span>
        ))}
      </div>
      <div className={cn(BOX, show(step >= 3), "flex items-center gap-2")}>
        <Check className="size-4 text-primary" />
        {t("connected", { name: PROVIDERS[picked] ?? PROVIDERS[0] })}
      </div>
      <div className={cn(BOX, show(step >= 4), "flex flex-col gap-2")}>
        <Ticket number={8} title={t("ticket")} />
        <p className={cn(show(step >= 5), "text-muted-foreground")}>{t("draft")}</p>
      </div>
    </>
  );
};

export const SCENES = {
  ai: { scene: Ai, last: 5, marks: [3, 4] },
  tickets: { scene: Tickets, last: 5, marks: [2, 4] },
  planning: { scene: Planning, last: 5, marks: [2, 3] },
  sprints: { scene: Sprints, last: 5, marks: [2, 4] },
  git: { scene: Git, last: 6, marks: [3, 4] },
  "day-plan": { scene: DayPlan, last: 7, marks: [2, 5] },
  team: { scene: Team, last: 4, marks: [2, 4] },
  wiki: { scene: Wiki, last: 5, marks: [3, 4] },
  discussions: { scene: Discussions, last: 6, marks: [2, 4], ms: 1200 },
  automation: { scene: Automation, last: 5, marks: [2, 5] },
  files: { scene: Files, last: 6, marks: [5, 6] },
} as const;
