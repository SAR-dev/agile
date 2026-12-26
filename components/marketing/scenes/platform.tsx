"use client";

import { Check, FileImage, FileText, FileVideo, GitMerge, ShieldAlert, ShieldCheck, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { BOX, MOVE, PEOPLE, type Scene, Status, Swap, show, Ticket, Verdict } from "./parts";

const DOC_NAME = "runbook.md";
const INFECTED = "invoice.pdf";

/** 0 two drafts, 1 separate edits merge, 2 the clashing line is shown, 3 one is picked, 4-5 published. */
export const Wiki: Scene = ({ step }) => {
  const ts = useTranslations("landing.story.wiki.scene");
  const picked = step >= 3;
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {(
          [
            [0, [ts("added"), ts("sixty")]],
            [1, [ts("ninety")]],
          ] as const
        ).map(([who, edits]) => (
          <div key={who} className={cn(BOX, "flex flex-col gap-1.5")}>
            <span className="flex items-center gap-2 font-medium">
              <UserAvatar name={PEOPLE[who]} /> {PEOPLE[who]}
            </span>
            {edits.map((edit) => (
              <span key={edit} className="text-muted-foreground">
                {edit}
              </span>
            ))}
          </div>
        ))}
      </div>
      <div className={cn(BOX, "flex flex-col gap-2 py-3")}>
        <span className="flex items-center justify-between font-mono">
          {DOC_NAME} <Lozenge tone="neutral">{step >= 4 ? "v5" : "v4"}</Lozenge>
        </span>
        <span className={cn("flex items-center justify-between gap-2 rounded-sm bg-status-done-bg px-2 py-1", show(step >= 1))}>
          {ts("added")}
          <GitMerge className="size-3.5 shrink-0 text-status-done-fg" />
        </span>
        <Swap
          on={picked}
          from={
            <div className={cn("grid grid-cols-2 gap-2", show(step >= 2))}>
              <span className="rounded-sm border border-destructive px-2 py-1">{ts("sixty")}</span>
              <span className={cn("rounded-sm border border-destructive px-2 py-1", step === 2 && "bg-danger-subtle")}>{ts("ninety")}</span>
            </div>
          }
          to={<span className="block rounded-sm bg-status-done-bg px-2 py-1">{ts("ninety")}</span>}
        />
      </div>
      <Verdict solved={picked} problem={ts("problem")} result={ts("result")} />
    </>
  );
};

/** 0 pull request merged, 1-2 the board is stale, 3 a rule is turned on, 4-5 the ticket moves. */
export const Automation: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ts = useTranslations("landing.story.automation.scene");
  const on = step >= 3;
  const done = step >= 4;
  return (
    <>
      <div className={cn(BOX, "flex items-center gap-2")}>
        <GitMerge className="size-4 shrink-0 text-status-done-fg" /> {ts("merged")}
      </div>
      <div className={cn(BOX, MOVE, "flex items-center gap-2", !done && step >= 1 && "border-destructive")}>
        <Ticket number={8} title={t("sample.dragBacklog")} />
        <span className="ml-auto shrink-0">
          <Status at={done ? 2 : 1} />
        </span>
      </div>
      <div className={cn(BOX, MOVE, "flex items-center gap-2 py-3", show(step >= 2), on && "border-primary bg-primary-subtle")}>
        <Zap className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1">{ts("rule")}</span>
        <span className={cn(MOVE, "flex h-4 w-7 shrink-0 rounded-full p-0.5", on ? "bg-primary" : "bg-border-strong")}>
          <span className={cn(MOVE, "size-3 rounded-full bg-card", on && "translate-x-3")} />
        </span>
      </div>
      <Verdict solved={done} problem={ts("problem")} result={ts("result")} />
    </>
  );
};

/** 1 uploads arrive, 2 the infected one is rejected, 3 the others pass, 4-5 media shrinks. */
export const Files: Scene = ({ step }) => {
  const ts = useTranslations("landing.story.files.scene");
  const shrunk = step >= 4;
  return (
    <>
      <div className={cn(BOX, MOVE, "flex items-center gap-2 py-3", show(step >= 1), step >= 2 && "border-destructive")}>
        <FileText className="size-4 shrink-0 text-muted-foreground" />
        <span className={cn("min-w-0 flex-1 truncate", step >= 2 && "line-through")}>{INFECTED}</span>
        <span className={cn("flex shrink-0 items-center gap-1", show(step >= 2))}>
          <ShieldAlert className="size-4 text-destructive" />
          <Lozenge tone="danger">{ts("rejected")}</Lozenge>
        </span>
      </div>
      {(
        [
          [FileImage, "screenshot.png", "6 MB", "900 KB", 15],
          [FileVideo, "demo.mp4", "40 MB", "12 MB", 30],
        ] as const
      ).map(([Icon, name, before, after, width]) => (
        <div key={name} className={cn(BOX, "flex flex-col gap-2 py-3", show(step >= 1))}>
          <span className="flex items-center gap-2">
            <Icon className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <span className="tabular-nums">{shrunk ? after : before}</span>
            <ShieldCheck className={cn(MOVE, "size-4 text-status-done-fg", step < 3 && "scale-50 opacity-0")} />
          </span>
          <span className="flex h-2 items-center rounded-full bg-muted">
            <span className={cn(MOVE, "block h-full rounded-full bg-primary/70")} style={{ width: `${shrunk ? width : 100}%` }} />
            <Check className={cn("ml-auto size-3.5 text-primary", show(step >= 5))} />
          </span>
        </div>
      ))}
      <Verdict solved={shrunk} problem={ts("problem")} result={ts("result")} />
    </>
  );
};
