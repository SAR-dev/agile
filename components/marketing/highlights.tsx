"use client";

import {
  ArrowDown,
  CalendarClock,
  Check,
  GitMerge,
  GitPullRequest,
  History,
  Image,
  Lock,
  Pencil,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  Video,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";
import { CommandBlock } from "./command-block";
import { RICH } from "./highlight";
import { DayPlanGraphic } from "./lazy-graphics";
import { useStory } from "./motion";
import { BRAND_ENV_LINES } from "./run-commands";

const PANEL = "flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4";
const BAR = "h-2 rounded-full bg-border";

/** Heading and facts on one side, one sketch of the product on the other. */
function Split({
  id,
  muted,
  pointKeys,
  children,
}: {
  id: "wiki" | "uploads" | "ai" | "security" | "brand" | "migrate" | "meetings" | "guardrails" | "day-plan";
  muted?: boolean;
  pointKeys: readonly string[];
  children: React.ReactNode;
}) {
  const t = useTranslations("landing");
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-4 border-b border-border", muted && "bg-muted")}>
      <div className="mx-auto grid w-full max-w-[1120px] grid-cols-1 gap-8 px-5 py-12 md:grid-cols-2 md:items-center md:gap-12 md:py-16">
        <div className="flex min-w-0 flex-col gap-2">
          <p className="text-[11px] font-semibold tracking-wide text-primary-strong uppercase">{t(`${id}.eyebrow`)}</p>
          <h2 id={`${id}-title`} className="text-xl font-semibold md:text-[28px] md:leading-tight">
            {t(`${id}.title`)}
          </h2>
          <p className="text-base text-muted-foreground">{t.rich(`${id}.description`, RICH)}</p>
          <ul className="mt-3 flex flex-col gap-2">
            {pointKeys.map((key) => (
              <li key={key} className="flex items-start gap-2 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t.rich(`${id}.points.${key}`, RICH)}</span>
              </li>
            ))}
          </ul>
        </div>
        {children}
      </div>
    </section>
  );
}

/** A card changes status on the board, then the chip inside the wiki page follows. */
export function Wiki() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  const { ref, step } = useStory(3, 800);
  const status = (moved: boolean) => (
    <Lozenge tone={moved ? "progress" : "neutral"}>{te(`ticketStatus.${moved ? "in_progress" : "todo"}`)}</Lozenge>
  );
  const ticket = (
    <>
      <TypeDot type="story" />
      <TicketKey projectKey="DEMO" number={8} />
      <span className="min-w-0 truncate text-xs">{t("sample.dragBacklog")}</span>
    </>
  );
  return (
    <Split id="wiki" muted pointKeys={["chips", "diagrams", "collaborate", "review"]}>
      <div ref={ref} aria-hidden="true" className="flex min-w-0 flex-col gap-3">
        <div className={cn(PANEL, "flex-row items-center gap-2 py-3", step === 1 && "border-primary")}>
          {ticket}
          <span className="ml-auto">{status(step > 0)}</span>
        </div>
        <div className={PANEL}>
          <span className={cn(BAR, "h-3 w-2/5 bg-foreground/70")} />
          <span className={BAR} />
          <span className={cn(BAR, "w-4/5")} />
          <span
            className={cn(
              "flex w-fit max-w-full items-center gap-2 rounded-md border border-border px-2 py-1 transition-colors duration-500",
              step >= 2 && "border-primary bg-primary-subtle",
            )}
          >
            {ticket}
            {status(step >= 2)}
          </span>
          <span className={cn(BAR, "w-3/4")} />
          <span className="flex items-center gap-1.5 rounded-md border border-dashed border-border-strong bg-muted p-2">
            <span className="size-5 rounded-sm border border-border bg-card" />
            <span className="h-px w-5 bg-border-strong" />
            <span
              className={cn(
                "size-5 rounded-full border transition-colors duration-500",
                step >= 3 ? "border-primary bg-primary-subtle" : "border-border bg-card",
              )}
            />
            <span className="h-px w-5 bg-border-strong" />
            <span className="size-5 rounded-sm border border-border bg-card" />
            <Pencil className="ml-auto size-3.5 text-muted-foreground" />
          </span>
          <span className={cn(BAR, "w-1/2")} />
        </div>
      </div>
    </Split>
  );
}

/** An action item becomes an ticket, then the pull request linked to it merges and the ticket follows. */
export function Meetings() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  const { ref, step } = useStory(3, 900);
  const fade = (visible: boolean) => cn("transition-opacity duration-300", !visible && "opacity-20");
  return (
    <Split id="meetings" pointKeys={["agenda", "actions", "devLinks"]}>
      <div ref={ref} aria-hidden="true" className="flex min-w-0 flex-col gap-2">
        <div className={PANEL}>
          <div className="flex items-center gap-2">
            <CalendarClock className="size-4 shrink-0 text-primary" />
            <span className="min-w-0 truncate text-sm font-medium">{t("meetings.demo.meeting")}</span>
          </div>
          <div
            className={cn(
              "flex items-center gap-2 rounded-md border border-border px-3 py-2 transition-colors duration-300",
              step === 1 && "border-primary bg-primary-subtle",
            )}
          >
            <span className="min-w-0 truncate text-xs">{t("sample.exportReport")}</span>
            <span className="ml-auto">
              {step >= 2 ? (
                <Lozenge tone="done">{t("meetings.demo.created")}</Lozenge>
              ) : (
                <Lozenge tone="neutral">{t("meetings.demo.convert")}</Lozenge>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
            <span className="min-w-0 truncate text-xs">{t("sample.setupGuide")}</span>
            <span className="ml-auto">
              <Lozenge tone="neutral">{t("meetings.demo.convert")}</Lozenge>
            </span>
          </div>
        </div>
        <ArrowDown className={cn("mx-auto size-4 text-muted-foreground", fade(step >= 2))} />
        <div className={cn(PANEL, "gap-2", fade(step >= 2))}>
          <div className="flex items-center gap-2">
            <TypeDot type="story" />
            <TicketKey projectKey="DEMO" number={15} />
            <span className="min-w-0 truncate text-xs">{t("sample.exportReport")}</span>
            <span className="ml-auto">
              <Lozenge tone={step >= 3 ? "done" : "todo"}>{te(`ticketStatus.${step >= 3 ? "done" : "todo"}`)}</Lozenge>
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <CalendarClock className="size-3.5" />
            {t("meetings.demo.fromMeeting")}
          </div>
          <div className={cn("flex items-center gap-2 rounded-md border border-border px-2 py-1.5", fade(step >= 3))}>
            {step >= 3 ? (
              <GitMerge className="size-4 text-status-done-fg" />
            ) : (
              <GitPullRequest className="size-4 text-status-progress-fg" />
            )}
            <span className="min-w-0 truncate text-xs">{t("meetings.demo.pullRequest")}</span>
            <span className="ml-auto">
              <Lozenge tone={step >= 3 ? "done" : "progress"}>{step >= 3 ? t("meetings.demo.merged") : t("meetings.demo.open")}</Lozenge>
            </span>
          </div>
        </div>
      </div>
    </Split>
  );
}

/** Plan the day from the work, time it, and see the team's day add up. */
export function DayPlan() {
  return (
    <Split id="day-plan" pointKeys={["plan", "timers", "team"]}>
      <div className="flex min-w-0 flex-col gap-2">
        <DayPlanGraphic />
      </div>
    </Split>
  );
}

/** Done is refused while a blocker is open; a lead confirms an override and the history records it. */
export function Guardrails() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  const { ref, step } = useStory(3, 900);
  const done = step >= 3;
  return (
    <Split id="guardrails" muted pointKeys={["transitions", "blocking", "override"]}>
      <div ref={ref} aria-hidden="true" className={PANEL}>
        <div className="flex items-center gap-2">
          <TypeDot type="story" />
          <TicketKey projectKey="DEMO" number={8} />
          <span className="min-w-0 truncate text-xs">{t("sample.dragBacklog")}</span>
          <span className="ml-auto">
            <Lozenge tone={done ? "done" : "progress"}>{te(`ticketStatus.${done ? "done" : "in_progress"}`)}</Lozenge>
          </span>
        </div>
        <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-xs">
          <span className="text-muted-foreground">{t("guardrails.demo.blockedBy")}</span>
          <TypeDot type="task" />
          <TicketKey projectKey="DEMO" number={12} />
          <span className="ml-auto">
            <Lozenge tone="todo">{te("ticketStatus.todo")}</Lozenge>
          </span>
        </div>
        <div
          className={cn(
            "flex items-center gap-2 rounded-md px-3 py-2 text-xs transition-all duration-300",
            step === 0 && "opacity-20",
            done ? "bg-status-done-bg text-status-done-fg" : "bg-danger-subtle text-danger-strong",
          )}
        >
          {done ? <History className="size-4 shrink-0" /> : <ShieldAlert className="size-4 shrink-0" />}
          {t(done ? "guardrails.demo.recorded" : "guardrails.demo.refused")}
        </div>
        <span
          className={cn(
            "w-fit rounded-md border border-border px-2 py-1 text-xs font-medium transition-colors duration-300",
            step < 2 && "opacity-20",
            step === 2 && "border-primary bg-primary-subtle text-primary-strong",
          )}
        >
          {t("guardrails.demo.override")}
        </span>
      </div>
    </Split>
  );
}

const DRAFT_WIDTHS = ["w-full", "w-5/6", "w-2/3"];

/** Ask for a draft, review it, insert it. Nothing reaches the description before the last step. */
export function Ai() {
  const t = useTranslations("landing");
  const { ref, step } = useStory(6, 500);
  const inserted = step >= 6;
  const button = "flex h-7 w-fit items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors";
  return (
    <Split id="ai" pointKeys={["server", "review", "summary"]}>
      <div ref={ref} aria-hidden="true" className={PANEL}>
        <span className="text-xs font-semibold">{t("ai.demo.description")}</span>
        <div className="flex flex-col gap-2 rounded-md border border-border p-3">
          {DRAFT_WIDTHS.map((width) => (
            <span key={width} className={cn(BAR, "transition-colors duration-500", width, inserted && "bg-foreground/50")} />
          ))}
        </div>
        <span className={cn(button, "border-border", step === 1 && "border-primary bg-primary-subtle text-primary-strong")}>
          <Sparkles className="size-3.5" />
          {t("ai.demo.draft")}
        </span>
        <div
          className={cn(
            "flex flex-col gap-2 rounded-md border border-dashed border-primary/50 p-3 transition-opacity duration-300",
            (step < 2 || inserted) && "opacity-30",
          )}
        >
          {DRAFT_WIDTHS.map((width, i) => (
            <span key={width} className={cn(BAR, "bg-primary/40 transition-opacity", width, step < i + 2 && "opacity-0")} />
          ))}
          <span className={cn(button, "self-end border-primary", step >= 5 && "bg-primary text-primary-foreground")}>
            {t("ai.demo.insert")}
          </span>
        </div>
      </div>
    </Split>
  );
}

const MEMBERS = [
  { name: "Aiko Tanaka", role: "lead" },
  { name: "Sam Lee", role: "member" },
  { name: "Priya Nair", role: "viewer" },
] as const;

/** A project is restricted, then each listed person gets a role. */
export function Security() {
  const t = useTranslations("landing");
  const { ref, step } = useStory(4, 600);
  return (
    <Split id="security" muted pointKeys={["roles", "signIn", "sso", "audit", "virusScan"]}>
      <div ref={ref} aria-hidden="true" className={PANEL}>
        <div className="flex items-center gap-2">
          <TicketKey projectKey="ENG" number={1} />
          <span
            className={cn(
              "ml-auto flex items-center gap-1.5 text-xs font-medium transition-colors",
              step > 0 ? "text-primary-strong" : "text-muted-foreground",
            )}
          >
            <Lock className="size-3.5" />
            {t("security.demo.restricted")}
          </span>
        </div>
        {MEMBERS.map(({ name, role }, i) => (
          <div key={name} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
            <UserAvatar name={name} />
            <span className="min-w-0 truncate text-xs">{name}</span>
            <span className={cn("ml-auto transition-opacity duration-300", step < i + 2 && "opacity-20")}>
              <Lozenge tone={role === "lead" ? "progress" : "neutral"}>{t(`security.demo.${role}`)}</Lozenge>
            </span>
          </div>
        ))}
      </div>
    </Split>
  );
}

/** A sample of what an operator can set, never the operator's own values: the colour is fixed on purpose. */
const SAMPLE_COLOR = "#2563eb";
const SWATCHES = ["#0f766e", SAMPLE_COLOR, "#be123c"] as const;

/** A header sketch gains a name, a logo and a colour, then the settings that did it. */
export function Brand() {
  const t = useTranslations("landing");
  const { ref, step } = useStory(3, 700);
  const coloured = step >= 3;
  return (
    <Split id="brand" muted pointKeys={["identity", "colour", "noRebuild", "icons"]}>
      <div className="flex min-w-0 flex-col gap-3">
        <div ref={ref} aria-hidden="true" className={PANEL}>
          <div className="flex items-center gap-2">
            <span
              style={coloured ? { backgroundColor: SAMPLE_COLOR } : undefined}
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-md bg-border text-xs font-semibold text-primary-foreground transition-colors duration-500",
                step >= 2 && "bg-primary",
              )}
            >
              {step >= 2 ? t("brand.demo.name").charAt(0) : null}
            </span>
            {step >= 1 ? <span className="text-base font-semibold">{t("brand.demo.name")}</span> : <span className={cn(BAR, "h-3 w-24")} />}
            <span
              style={coloured ? { backgroundColor: SAMPLE_COLOR } : undefined}
              className={cn(
                "ml-auto flex h-7 items-center rounded-md bg-border px-3 text-xs font-medium text-transparent transition-colors duration-500",
                coloured && "text-primary-foreground",
              )}
            >
              {t("brand.demo.signIn")}
            </span>
          </div>
          <span className={cn("text-xs text-muted-foreground transition-opacity duration-300", step < 2 && "opacity-0")}>
            {t("brand.demo.tagline")}
          </span>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold">{t("brand.demo.swatch")}</span>
            {SWATCHES.map((color) => (
              <span
                key={color}
                style={{ backgroundColor: color }}
                className={cn(
                  "size-5 rounded-full ring-offset-2 ring-offset-card transition-shadow",
                  coloured && color === SAMPLE_COLOR && "ring-2 ring-foreground",
                )}
              />
            ))}
          </div>
        </div>
        <CommandBlock
          lines={BRAND_ENV_LINES}
          prompt={false}
          label={t("brand.commandLabel")}
          copyLabel={t("brand.copy")}
          copiedLabel={t("runLocally.copied")}
        />
      </div>
    </Split>
  );
}

/** Dry runs from the runbook: they plan the import and write nothing. */
const IMPORT_LINES = [
  "node cli.js import --source jira --input <dir|csv> --workspace <slug> --dry-run",
  "node cli.js import --source confluence --input <dir> --workspace <slug> --dry-run",
];

export function Migrate() {
  const t = useTranslations("landing");
  return (
    <Split id="migrate" muted pointKeys={["fresh", "dryRun", "import"]}>
      <CommandBlock
        lines={IMPORT_LINES}
        label={t("migrate.commandLabel")}
        copyLabel={t("migrate.copy")}
        copiedLabel={t("runLocally.copied")}
      />
    </Split>
  );
}

export function Uploads() {
  const t = useTranslations("landing");
  const items = [
    { key: "scan", Icon: ScanSearch },
    { key: "image", Icon: Image },
    { key: "video", Icon: Video },
  ] as const;
  return (
    <Split id="uploads" pointKeys={["off"]}>
      <ul className="flex min-w-0 flex-col gap-3">
        {items.map(({ key, Icon }) => (
          <li key={key} className={cn(PANEL, "flex-row items-start")}>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary-strong">
              <Icon className="size-5" aria-hidden="true" />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="text-base font-semibold">{t(`uploads.items.${key}.title`)}</span>
              <span className="text-sm text-muted-foreground">{t(`uploads.items.${key}.body`)}</span>
            </span>
          </li>
        ))}
      </ul>
    </Split>
  );
}
