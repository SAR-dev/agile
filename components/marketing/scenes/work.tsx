"use client";

import { MousePointer2, Sheet } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { BOX, Chat, MOVE, PEOPLE, type Scene, Status, Swap, show, Ticket, Verdict } from "./parts";

const PROVIDER = "Ollama";

/** A one-line bug report: 1 draft asked, 2-3 details written, 4 reviewed, 5 saved. */
export const Ai: Scene = ({ step }) => {
  const t = useTranslations("landing.story.ai.scene");
  return (
    <>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{t("runsOn")}</span>
        <Lozenge tone="neutral">{PROVIDER}</Lozenge>
      </div>
      <div className={cn(BOX, "flex flex-col gap-3 py-3")}>
        <Ticket number={21} type="bug" title={t("vague")} />
        <Swap
          on={step >= 2}
          from={<p className="text-muted-foreground">{t("empty")}</p>}
          to={
            <ul className="flex flex-col gap-1.5">
              <li className={show(step >= 2)}>{t("steps")}</li>
              <li className={show(step >= 3)}>{t("expected")}</li>
              <li className={show(step >= 3)}>{t("actual")}</li>
            </ul>
          }
        />
        <span
          className={cn(
            MOVE,
            "w-fit self-end rounded-md border border-border px-3 py-1 font-medium",
            (step === 1 || step === 4) && "border-primary bg-primary text-primary-foreground",
          )}
        >
          {t(step >= 5 ? "saved" : step >= 2 ? "save" : "draft")}
        </span>
      </div>
      <Verdict solved={step >= 5} problem={t("problem")} result={t("result")} />
    </>
  );
};

/** 0 request, 1-2 chat buries it, 3 ticket, 4 owner and priority, 5 in progress, 6 done. */
export const Tickets: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ts = useTranslations("landing.story.tickets.scene");
  return (
    <>
      <Chat who={2} text={ts("request")} className={step >= 1 && step < 3 ? "opacity-40" : undefined} />
      <Swap
        on={step >= 3}
        from={
          <div className="flex flex-col gap-3">
            <Chat who={0} text={ts("noiseOne")} className={show(step >= 1)} />
            <Chat who={1} text={ts("noiseTwo")} className={show(step >= 2)} />
          </div>
        }
        to={
          <div className={cn(BOX, "flex flex-col gap-3 py-3")}>
            <Ticket number={21} type="bug" title={t("sample.retryUploads")} />
            <div className={cn("flex h-7 items-center gap-2", show(step >= 4))}>
              <UserAvatar name={PEOPLE[1]} />
              <span>{PEOPLE[1]}</span>
              <Lozenge tone="neutral">{ts("high")}</Lozenge>
              <span className="ml-auto">
                <Status at={step - 4} />
              </span>
            </div>
          </div>
        }
      />
      <Verdict solved={step >= 4} problem={ts("problem")} result={ts("result")} />
    </>
  );
};

/** 1 a task runs late, 2 it is dragged, 3 dependent work follows, 4 the release date moves. */
export const Planning: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ts = useTranslations("landing.story.planning.scene");
  const moved = step >= 3;
  const rows = [
    { key: "dragBacklog", left: 4, width: step >= 1 ? 38 : 22 },
    { key: "retryUploads", left: moved ? 42 : 26, width: 26 },
    { key: "exportReport", left: moved ? 68 : 52, width: 22 },
  ] as const;
  return (
    <>
      <div className={cn(BOX, "flex flex-col gap-3 py-3")}>
        {rows.map(({ key, left, width }, i) => (
          <div key={key} className="grid grid-cols-[42%_1fr] items-center gap-2">
            <span className="truncate">{t(`sample.${key}`)}</span>
            <span className="relative h-6">
              <span
                className={cn(MOVE, "absolute inset-y-0 rounded-md", i === 0 && step >= 1 ? "bg-destructive/70" : "bg-primary/70")}
                style={{ left: `${left}%`, width: `${width}%` }}
              />
              {i === 1 ? (
                <MousePointer2
                  className={cn(MOVE, "absolute top-3 size-4 fill-foreground text-card", (step < 2 || step > 3) && "opacity-0")}
                  style={{ left: `${left + width / 2}%` }}
                />
              ) : null}
            </span>
          </div>
        ))}
        <div className="flex items-center justify-between border-t border-border pt-3">
          <span className="font-medium">{ts("release")}</span>
          <span className={cn(MOVE, "rounded-md px-2 py-1 font-semibold", step >= 4 ? "bg-primary text-primary-foreground" : "bg-muted")}>
            {ts(step >= 4 ? "dateNew" : "dateOld")}
          </span>
        </div>
      </div>
      <div className={cn(BOX, "flex items-center gap-2 text-muted-foreground", show(step >= 1))}>
        <Sheet className="size-4 shrink-0" />
        <span className={cn(step >= 4 && "line-through")}>{ts("spreadsheet")}</span>
      </div>
      <Verdict solved={step >= 4} problem={ts("problem")} result={ts("result")} />
    </>
  );
};

/** Share of the burndown drawn at each step: it goes flat, then drops once the blocker is moved out. */
const DRAWN = [20, 45, 65, 65, 82, 100] as const;

/** 1-2 work stalls on a blocked ticket, 3 it moves to the next sprint, 4-5 the rest gets done. */
export const Sprints: Scene = ({ step }) => {
  const t = useTranslations("landing");
  const ts = useTranslations("landing.story.sprints.scene");
  const moved = step >= 3;
  return (
    <>
      <div className={cn(BOX, "relative h-28")}>
        <svg aria-hidden="true" viewBox="0 0 200 100" preserveAspectRatio="none" className="size-full fill-none">
          <path d="M0 8 L200 92" className="stroke-muted-foreground/50" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
          <path
            d="M0 8 H20 V24 H45 V40 H60 V48 H130 V66 H165 V80 H190 V92 H200"
            className={cn(MOVE, moved ? "stroke-primary" : "stroke-destructive")}
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
            style={{ clipPath: `inset(0 ${100 - (DRAWN[step] ?? 100)}% 0 0)` }}
          />
        </svg>
      </div>
      <div className={cn(BOX, "flex items-center gap-2")}>
        <Ticket number={8} title={t("sample.dragBacklog")} />
        <span className="ml-auto">
          <Status at={step >= 4 ? 2 : 1} />
        </span>
      </div>
      <div className={cn(BOX, MOVE, "flex items-center gap-2", step >= 1 && !moved && "border-destructive", moved && "opacity-60")}>
        <Ticket number={21} type="bug" title={t("sample.retryUploads")} />
        <span className="ml-auto shrink-0">
          <Swap
            on={moved}
            from={
              <span className={show(step >= 1)}>
                <Lozenge tone="danger">{t("preview.blocked")}</Lozenge>
              </span>
            }
            to={<Lozenge tone="neutral">{ts("nextSprint")}</Lozenge>}
          />
        </span>
      </div>
      <Verdict solved={step >= 4} problem={ts("problem")} result={ts("result")} />
    </>
  );
};
