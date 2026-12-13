import { Cog, Database, Globe, HardDrive, Mail, Server, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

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

export function BoardPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  return (
    // Decorative product sketch: the surrounding copy carries the meaning, so hide it from assistive tech.
    <div aria-hidden="true" className="rounded-xl border border-border bg-muted p-3 md:p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-base font-semibold">{t("preview.sprintName", { number: 4 })}</span>
        <span className="text-xs text-muted-foreground">{t("preview.sprintMeta")}</span>
        <Lozenge tone="progress" className="ml-auto">
          {te("sprintState.active")}
        </Lozenge>
      </div>
      <div className="mt-2.5 mb-3 h-1.5 overflow-hidden rounded-full bg-border">
        <div className="feature-fill-soft h-full w-2/3 rounded-full bg-primary" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PREVIEW_COLUMNS.map((col, index) => (
          <div key={col.status} className={`${index > 1 ? "hidden sm:flex" : "flex"} flex-col gap-2.5 border-t-[3px] pt-2 ${col.bar}`}>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold">{te(`issueStatus.${col.status}`)}</span>
              <span className="text-muted-foreground">{col.cards.length}</span>
            </div>
            {col.cards.map((card, row) => {
              const inner = (
                <div
                  key={card.number}
                  style={{ animationDelay: `${350 + index * 140 + row * 90}ms` }}
                  className={cn(
                    "reveal-rise flex flex-col gap-2 rounded-lg border border-border bg-card p-3",
                    card.number === 15 && "border-primary/40 shadow-sm",
                  )}
                >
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
                </div>
              );
              return card.number === 15 ? (
                <div key={card.number} className="feature-drag" style={{ animationDuration: "12s" }}>
                  {inner}
                </div>
              ) : (
                <div key={card.number}>{inner}</div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function PlanPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  return (
    <div aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{t("plan.releases")}</p>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="flex w-32 shrink-0 flex-col">
              <span className="truncate text-sm font-medium">{t("plan.releaseLaunch")}</span>
              <span className="text-xs text-muted-foreground">{t("plan.releaseLaunchDates")}</span>
            </div>
            <div className="relative h-5 flex-1 rounded-md bg-muted">
              <div className="feature-fill-soft absolute top-1 left-[8%] h-3 w-[58%] rounded-full bg-status-progress-bar">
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
              <div className="feature-fill-soft absolute top-1 left-[38%] h-3 w-[46%] rounded-full bg-rail">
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
            <div className="feature-fill origin-left h-full w-[66%] rounded-full bg-status-done-bar" />
          </div>
          <span className="text-xs text-muted-foreground">{t("plan.childrenDone", { done: 4, total: 6 })}</span>
        </div>
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{t("plan.velocity")}</p>
        <div className="mt-3 flex h-20 items-end gap-2" aria-hidden="true">
          {[38, 52, 44, 66, 58].map((height, i) => (
            <div
              key={height}
              className="feature-grow-y w-full rounded-t-sm bg-primary"
              style={{ height: `${height}%`, animationDelay: `${i * 280}ms` }}
            />
          ))}
        </div>
        <div className="mt-4 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-todo-bar" /> {te("issueStatus.todo")}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-progress-bar" /> {te("issueStatus.in_progress")}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-0.5 w-4 bg-status-done-bar" /> {te("issueStatus.done")}
          </span>
        </div>
        <p className="mt-4 text-sm font-semibold">{t("plan.myOpen")}</p>
        <div className="relative mt-2 flex flex-col divide-y divide-border">
          <span className="feature-scan-y-sm pointer-events-none absolute inset-x-0 top-0 h-9 rounded-md bg-primary-subtle/50" />
          {[
            {
              number: 12,
              titleKey: "reviewInvite" as const,
              type: "task" as IssueType,
              tone: "neutral" as const,
              labelKey: "todo" as const,
            },
            {
              number: 8,
              titleKey: "dragBacklog" as const,
              type: "story" as IssueType,
              tone: "progress" as const,
              labelKey: "in_progress" as const,
            },
          ].map((row) => (
            <div key={row.number} className="relative flex h-9 items-center gap-2 text-sm">
              <TypeDot type={row.type} />
              <IssueKey projectKey="DEMO" number={row.number} />
              <span className="min-w-0 flex-1 truncate">{t(`sample.${row.titleKey}`)}</span>
              <span className="text-xs text-muted-foreground">{t("plan.points", { done: 16, total: 24 })}</span>
              <Lozenge tone={row.tone}>{te(`issueStatus.${row.labelKey}`)}</Lozenge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function PlatformPreview() {
  const t = useTranslations("landing");
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="rounded-xl border border-border bg-card p-4 font-mono text-xs leading-relaxed">
        <p className="break-all">
          <span className="text-primary-strong">$</span> {t("platform.codeRequest")}
          <span className="feature-caret ml-1 inline-block h-3 w-px bg-foreground align-middle" />
        </p>
        <p className="mt-2 break-all text-muted-foreground">{t("platform.codeResponse")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-4">
        <span className="feature-pop-loop" style={{ animationDelay: "0ms" }}>
          <Lozenge tone="progress">{t("platform.ruleWhen")}</Lozenge>
        </span>
        <span className="text-muted-foreground">→</span>
        <span className="feature-pop-loop" style={{ animationDelay: "700ms" }}>
          <Lozenge>{t("platform.ruleCondition")}</Lozenge>
        </span>
        <span className="text-muted-foreground">→</span>
        <span className="feature-pop-loop" style={{ animationDelay: "1400ms" }}>
          <Lozenge tone="done">{t("platform.ruleThen")}</Lozenge>
        </span>
      </div>
    </div>
  );
}

/** Decorative deployment sketch: browser → Caddy → app → data services. */
export function StackPreview() {
  const t = useTranslations("landing");
  const services = [
    { icon: Database, key: "database" },
    { icon: HardDrive, key: "storage" },
    { icon: Cog, key: "worker" },
  ] as const;
  return (
    <div aria-hidden="true" className="flex flex-col items-center gap-2 rounded-xl border border-border bg-card p-4">
      <div
        style={{ animationDelay: "0ms" }}
        className="feature-pulse-loop flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-muted px-3 py-2 text-xs"
      >
        <Globe className="size-4 text-primary" />
        {t("selfHosting.diagram.browser")}
      </div>
      <div className="relative h-3 w-px bg-border">
        <span className="feature-packet absolute -left-[2.5px] top-0 size-1.5 rounded-full bg-primary" />
      </div>
      <div
        style={{ animationDelay: "600ms" }}
        className="feature-pulse-loop flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs"
      >
        <ShieldCheck className="size-4 text-primary" />
        {t("selfHosting.diagram.edge")}
      </div>
      <div className="relative h-3 w-px bg-border">
        <span
          className="feature-packet absolute -left-[2.5px] top-0 size-1.5 rounded-full bg-primary"
          style={{ animationDelay: "900ms" }}
        />
      </div>
      <div
        style={{ animationDelay: "1200ms" }}
        className="feature-pulse-loop flex w-full items-center justify-center gap-2 rounded-lg border border-primary/30 bg-primary-subtle px-3 py-2 text-xs font-medium text-primary-strong"
      >
        <Server className="size-4" />
        {t("selfHosting.diagram.app")}
      </div>
      <div style={{ animationDelay: "1800ms" }} className="feature-pulse-loop grid w-full grid-cols-3 gap-2 pt-1">
        {services.map(({ icon: Icon, key }) => (
          <div
            key={key}
            className="flex flex-col items-center gap-1 rounded-md border border-border bg-muted px-2 py-2 text-center text-[11px]"
          >
            <Icon className="size-3.5 text-rail-foreground" />
            {t(`selfHosting.diagram.${key}`)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Decorative sign-in sketch: emailed code, then an optional 2FA step. */
export function AccessPreview() {
  const t = useTranslations("landing");
  return (
    <div aria-hidden="true" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Mail className="size-3.5" />
        {t("access.preview.email")}
      </div>
      <div className="mt-3 flex gap-1.5">
        {["4", "8", "2", "0", "7", "1"].map((digit, i) => (
          <span
            key={digit}
            className="flex h-9 flex-1 items-center justify-center rounded-md border border-border bg-background font-mono text-sm"
          >
            <span className="feature-pop-loop" style={{ animationDelay: `${i * 260}ms` }}>
              {digit}
            </span>
          </span>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-3.5 text-primary" />
        {t("access.preview.twoFactor")}
      </div>
      <div className="mt-2 flex gap-1.5">
        {["1", "9", "3", "5", "0", "6"].map((digit, i) => (
          <span
            key={digit}
            className="flex h-7 flex-1 items-center justify-center rounded-md border border-border bg-muted font-mono text-xs"
          >
            <span className="feature-pop-loop" style={{ animationDelay: `${1400 + i * 220}ms` }}>
              {digit}
            </span>
          </span>
        ))}
      </div>
      <div
        className="feature-pulse-loop mt-4 flex h-8 items-center justify-center rounded-md bg-primary text-xs font-medium text-primary-foreground"
        style={{ animationDelay: "2400ms" }}
      >
        {t("access.preview.submit")}
      </div>
    </div>
  );
}
