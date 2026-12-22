"use client";

import { ArrowDown, FileImage, FileVideo, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { IssueKey, type IssueType, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { usePaused, usePrefersReducedMotion } from "./motion";

/** Decorative screens built from the app's own components and tokens, with sample data. */
type ScreenProps = { active: boolean };

const BOX = "min-w-0 rounded-lg border border-border";
const BAR = "h-2 rounded-full bg-border";

/** Steps 0..last while the slide is showing; the finished state otherwise and under reduced motion. */
function usePhase(active: boolean, last: number, ms: number) {
  const reduced = usePrefersReducedMotion();
  const paused = usePaused();
  const [step, setStep] = React.useState(0);
  React.useEffect(() => {
    if (!active) setStep(0);
  }, [active]);
  React.useEffect(() => {
    if (!active || paused || step >= last) return;
    const id = setTimeout(() => setStep(step + 1), ms);
    return () => clearTimeout(id);
  }, [active, paused, step, last, ms]);
  return reduced ? last : step;
}

function Row({ number, type, title, status }: { number: number; type: IssueType; title: string; status: "todo" | "in_progress" | "done" }) {
  const te = useTranslations("enums");
  return (
    <span className="flex w-full min-w-0 items-center gap-2 rounded-md border border-border bg-card px-2 py-1.5">
      <TypeDot type={type} />
      <IssueKey projectKey="DEMO" number={number} />
      <span className="min-w-0 flex-1 truncate text-xs">{title}</span>
      <Lozenge tone={status === "in_progress" ? "progress" : status === "done" ? "done" : "neutral"}>{te(`issueStatus.${status}`)}</Lozenge>
    </span>
  );
}

export function PlanScreen() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  const columns = [
    { status: "todo", bar: "border-status-todo-bar", number: 12, type: "task", title: "reviewInvite" },
    { status: "in_progress", bar: "border-status-progress-bar", number: 8, type: "story", title: "dragBacklog" },
    { status: "done", bar: "border-status-done-bar", number: 15, type: "story", title: "exportReport" },
  ] as const;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className={cn(BOX, "grid grid-cols-3 gap-2 bg-muted p-2")}>
        {columns.map((c) => (
          <div key={c.status} className={cn("flex min-w-0 flex-col gap-2 border-t-[3px] pt-2", c.bar)}>
            <span className="truncate text-xs font-semibold">{te(`issueStatus.${c.status}`)}</span>
            <div className="flex min-h-20 flex-col justify-between gap-2 rounded-md border border-border bg-card p-2">
              <span className="line-clamp-2 text-xs font-medium">{t(`sample.${c.title}`)}</span>
              <span className="flex items-center gap-1">
                <TypeDot type={c.type} />
                <IssueKey projectKey="DEMO" number={c.number} />
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className={cn(BOX, "flex flex-col gap-2.5 p-3")}>
        <span className="text-base font-semibold">{t("sample.setupGuide")}</span>
        <span className={cn(BAR, "w-full")} />
        <Row number={8} type="story" title={t("sample.dragBacklog")} status="in_progress" />
        <span className={cn(BAR, "w-3/4")} />
        <Row number={15} type="story" title={t("sample.exportReport")} status="done" />
        <span className={cn(BAR, "w-1/2")} />
      </div>
    </div>
  );
}

export function DiagramScreen({ active }: ScreenProps) {
  const t = useTranslations("landing.carousel.demo");
  const drawn = usePhase(active, 1, 2200) === 1;
  const node = "rounded-md border border-primary bg-primary-subtle px-3 py-2 text-xs font-medium text-primary-strong";
  return (
    <div className={cn(BOX, "overflow-hidden")}>
      <div className="flex gap-1 border-b border-border bg-muted p-1.5 text-xs font-medium">
        {(["source", "preview"] as const).map((tab) => (
          <span key={tab} className={cn("rounded-md px-2.5 py-1", (tab === "preview") === drawn && "bg-card shadow-sm")}>
            {t(tab)}
          </span>
        ))}
        <span className="ml-auto px-2 py-1 text-muted-foreground">{t("language")}</span>
      </div>
      <div className="grid min-h-48 *:col-start-1 *:row-start-1">
        <pre className={cn("p-4 font-mono text-xs leading-6 transition-opacity duration-500", drawn && "opacity-0")}>
          {`flowchart LR\n  Idea --> Issue\n  Issue --> Review\n  Review --> Release`}
        </pre>
        <div
          className={cn(
            "flex flex-col items-center justify-center gap-1 p-3 transition-opacity duration-500 md:flex-row md:gap-3",
            !drawn && "opacity-0",
          )}
        >
          {(["idea", "issue", "review", "release"] as const).map((key, i) => (
            <React.Fragment key={key}>
              {i > 0 ? <ArrowDown className="size-4 text-muted-foreground md:-rotate-90" /> : null}
              <span className={node}>{t(key)}</span>
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

export function UploadScreen({ active }: ScreenProps) {
  const t = useTranslations("landing.carousel.demo");
  const step = usePhase(active, 2, 1600);
  const files = [
    { name: "release-demo.mp4", Icon: FileVideo },
    { name: "checkout-error.png", Icon: FileImage },
  ];
  return (
    <div className="flex min-h-48 flex-col justify-center gap-3">
      {files.map(({ name, Icon }) => (
        <div key={name} className={cn(BOX, "flex flex-col gap-2.5 p-3")}>
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <Icon className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            <Lozenge tone={step === 2 ? "done" : "progress"}>{t(step === 0 ? "scanning" : step === 1 ? "compressing" : "ready")}</Lozenge>
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-border">
            <span
              className={cn(
                "block h-full rounded-full transition-all duration-1000",
                step === 2 ? "w-full bg-status-done-bar" : "bg-primary",
                step === 0 && "w-1/3",
                step === 1 && "w-2/3",
              )}
            />
          </span>
          <span className={cn("flex items-center gap-1.5 text-xs text-muted-foreground", step === 0 && "opacity-0")}>
            <ShieldCheck className="size-3.5 text-status-done-fg" />
            {t("clean")}
          </span>
        </div>
      ))}
      <span className="text-xs text-muted-foreground">{t("optional")}</span>
    </div>
  );
}

export function RoadmapScreen() {
  const t = useTranslations("landing");
  const bars = [
    { label: t("sample.onboarding"), pos: "left-[2%] w-[38%]", tone: "bg-status-done-bar" },
    { label: t("sample.setupGuide"), pos: "left-[40%] w-[30%]", tone: "bg-status-progress-bar" },
    { label: t("sample.releases"), pos: "left-[70%] w-[26%]", tone: "bg-status-todo-bar" },
  ];
  return (
    <div className="grid gap-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className={cn(BOX, "flex flex-col justify-center gap-3 p-3")}>
        {bars.map((bar, i) => (
          <div key={bar.label} className="flex items-center gap-2">
            <span className="w-20 shrink-0 truncate text-xs">{bar.label}</span>
            <span className="relative h-7 flex-1 rounded-md bg-muted">
              <span className={cn("absolute top-1.5 h-4 rounded-full", bar.pos, bar.tone)} />
              {i > 0 ? (
                <span
                  className={cn(
                    "absolute -top-4 h-7 w-2 rounded-bl-md border-b-2 border-l-2 border-foreground/40",
                    i === 1 ? "left-[38%]" : "left-[68%]",
                  )}
                />
              ) : null}
            </span>
          </div>
        ))}
      </div>
      <div className={cn(BOX, "p-3")}>
        <span className="text-xs font-semibold">{t("plan.velocity")}</span>
        <div className="mt-2 flex h-24 items-end gap-2">
          {["h-2/5", "h-1/2", "h-2/5", "h-3/4", "h-3/5"].map((h, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed sample bars
            <span key={i} className={cn("w-full rounded-t-sm bg-primary", h)} />
          ))}
        </div>
        <span className="mt-3 flex items-center gap-2 text-xs">
          <Lozenge tone="danger">{t("preview.blocked")}</Lozenge>
          <span className="min-w-0 truncate">{t("sample.retryUploads")}</span>
        </span>
      </div>
    </div>
  );
}
