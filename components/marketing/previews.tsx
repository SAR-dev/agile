"use client";

import { Cog, Database, Globe, HardDrive, Server, ShieldCheck } from "lucide-react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import { Fragment } from "react";
import { Lozenge } from "@/components/ui/lozenge";
import { TicketKey, type TicketType, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";
import { CodeBlock } from "./code-block";
import { useStory } from "./motion";

export function PlanPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  return (
    <div aria-hidden="true" className="grid gap-4 md:grid-cols-2">
      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{t("plan.releases")}</p>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="flex w-32 shrink-0 flex-col">
              <span className="truncate text-sm font-medium">{t("plan.releaseLaunch")}</span>
              <span className="text-xs text-muted-foreground">{t("plan.releaseLaunchDates")}</span>
            </div>
            <div className="relative h-5 flex-1 rounded-md bg-muted">
              <div className="absolute top-1 left-[8%] h-3 w-[58%] rounded-full bg-status-progress-bar">
                <span className="absolute top-1/2 -right-1 size-2 -translate-y-1/2 rounded-full bg-primary" />
              </div>
            </div>
            <Lozenge tone="progress">{te("releaseState.active")}</Lozenge>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex w-32 shrink-0 flex-col">
              <span className="truncate text-sm font-medium">{t("plan.releaseNext")}</span>
              <span className="text-xs text-muted-foreground">{t("plan.releaseNextDates")}</span>
            </div>
            <div className="relative h-5 flex-1 rounded-md bg-muted">
              <div className="absolute top-1 left-[38%] h-3 w-[46%] rounded-full bg-rail">
                <span className="absolute top-1/2 -right-1 size-2 -translate-y-1/2 rounded-full bg-foreground/40" />
              </div>
            </div>
            <Lozenge>{te("releaseState.planned")}</Lozenge>
          </div>
        </div>
        <p className="mt-4 text-sm font-semibold">{t("plan.epicProgress")}</p>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-sm">{t("plan.epicName")}</span>
          <div className="h-1.5 flex-1 rounded-full bg-rail">
            <div className="h-full w-[66%] rounded-full bg-status-done-bar" />
          </div>
          <span className="text-xs text-muted-foreground">{t("plan.childrenDone", { done: 4, total: 6 })}</span>
        </div>
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{t("plan.velocity")}</p>
        <div className="mt-3 flex h-20 items-end gap-2" aria-hidden="true">
          {[38, 52, 44, 66, 58].map((height) => (
            <span key={height} className="w-full rounded-t-sm bg-primary" style={{ height: `${height}%` }} />
          ))}
        </div>
        <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-todo-bar" /> {te("ticketStatus.todo")}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-progress-bar" /> {te("ticketStatus.in_progress")}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-done-bar" /> {te("ticketStatus.done")}
          </span>
        </div>
        <p className="mt-4 text-sm font-semibold">{t("plan.myOpen")}</p>
        <div className="relative mt-2 flex flex-col divide-y divide-border">
          {[
            {
              number: 12,
              titleKey: "reviewInvite" as const,
              type: "task" as TicketType,
              tone: "neutral" as const,
              labelKey: "todo" as const,
            },
            {
              number: 8,
              titleKey: "dragBacklog" as const,
              type: "story" as TicketType,
              tone: "progress" as const,
              labelKey: "in_progress" as const,
            },
          ].map((row) => (
            <div key={row.number} className="relative flex h-9 items-center gap-2 text-sm">
              <TypeDot type={row.type} />
              <TicketKey projectKey="DEMO" number={row.number} />
              <span className="min-w-0 flex-1 truncate">{t(`sample.${row.titleKey}`)}</span>
              <Lozenge tone={row.tone}>{te(`ticketStatus.${row.labelKey}`)}</Lozenge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** One journey: the API request goes out, the response comes back, and the automation rule fires. */
export function PlatformPreview() {
  const t = useTranslations("landing");
  const { ref, step } = useStory(7, 450);
  const rule = [
    { key: "ruleWhen", tone: "progress" },
    { key: "ruleCondition", tone: "neutral" },
    { key: "ruleThen", tone: "done" },
  ] as const;
  return (
    <div ref={ref} aria-hidden="true" className="flex min-w-0 flex-col gap-4">
      <CodeBlock step={step} />
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-4">
        {rule.map(({ key, tone }, i) => (
          <Fragment key={key}>
            {i > 0 ? <span className="text-muted-foreground">→</span> : null}
            <span className={cn("transition-[opacity,scale] duration-300", step < 5 + i && "scale-95 opacity-30")}>
              <Lozenge tone={tone}>{t(`platform.${key}`)}</Lozenge>
            </span>
          </Fragment>
        ))}
      </div>
    </div>
  );
}

/** Deployment sketch: one request travels browser → HTTPS proxy → app → data services, and each stop stays lit. */
export function StackPreview() {
  const t = useTranslations("landing");
  const { ref, step, run } = useStory(6, 500);
  const nodes = [
    { icon: Globe, key: "browser" },
    { icon: ShieldCheck, key: "edge" },
    { icon: Server, key: "app" },
  ] as const;
  const services = [
    { icon: Database, key: "database" },
    { icon: HardDrive, key: "storage" },
    { icon: Cog, key: "worker" },
  ] as const;
  const lit = "border-primary bg-primary-subtle text-primary-strong";
  return (
    <div ref={ref} aria-hidden="true" className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-4">
      {nodes.map(({ icon: Icon, key }, i) => (
        <Fragment key={key}>
          <div
            className={cn(
              "flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs transition-colors",
              step >= i * 2 && lit,
            )}
          >
            <Icon className="size-4 text-primary" />
            {t(`selfHosting.diagram.${key}`)}
          </div>
          <div className="relative h-5 w-px bg-border">
            {step === i * 2 + 1 ? (
              <motion.span
                key={run}
                className="absolute -left-[3.5px] -mt-1 size-2 rounded-full bg-primary"
                initial={{ top: "0%" }}
                animate={{ top: "100%" }}
                transition={{ duration: 0.45, ease: "linear" }}
              />
            ) : null}
          </div>
        </Fragment>
      ))}
      <div className="grid w-full grid-cols-3 gap-2">
        {services.map(({ icon: Icon, key }) => (
          <div
            key={key}
            className={cn(
              "flex flex-col items-center gap-1 rounded-md border border-border bg-muted px-2 py-2 text-center text-[11px] transition-colors",
              step >= 6 && lit,
            )}
          >
            <Icon className="size-3.5 text-rail-foreground" />
            {t(`selfHosting.diagram.${key}`)}
          </div>
        ))}
      </div>
    </div>
  );
}
