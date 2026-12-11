import {
  Bell,
  BookOpen,
  Braces,
  Check,
  Command,
  Gauge,
  KanbanSquare,
  ListTodo,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { IssueKey, type IssueType, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { Kbd } from "@/components/ui/kbd";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

const FEATURES: { icon: React.ComponentType<{ className?: string }>; key: FeatureKey }[] = [
  { icon: KanbanSquare, key: "board" },
  { icon: ListTodo, key: "backlog" },
  { icon: BookOpen, key: "wiki" },
  { icon: Timer, key: "issues" },
  { icon: Search, key: "search" },
  { icon: Bell, key: "notifications" },
  { icon: Gauge, key: "reports" },
  { icon: SlidersHorizontal, key: "configure" },
  { icon: Braces, key: "platform" },
];

type FeatureKey = "board" | "backlog" | "wiki" | "issues" | "search" | "notifications" | "reports" | "configure" | "platform";

const SHORTCUTS: { keys: string[]; key: ShortcutKey }[] = [
  { keys: ["⌘K"], key: "search" },
  { keys: ["C"], key: "createIssue" },
  { keys: ["G", "B"], key: "goToBoard" },
  { keys: ["G", "I"], key: "goToIssues" },
  { keys: ["G", "W"], key: "goToWiki" },
];

type ShortcutKey = "search" | "createIssue" | "goToBoard" | "goToIssues" | "goToWiki";

const SELF_HOSTING_KEYS = ["docker", "search", "backups", "edge"] as const;

const ACCESS_STEPS = ["invite", "accept", "signIn"] as const;

type PreviewCard = {
  number: number;
  title: string;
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
      { number: 12, title: "Review invite email wording", type: "task", priority: "medium", points: 2, assignee: "Aiko Tanaka" },
      { number: 15, title: "Export the sprint report", type: "story", priority: "low", points: 3, assignee: "Sam Lee" },
    ],
  },
  {
    status: "in_progress",
    bar: "border-status-progress-bar",
    cards: [
      { number: 8, title: "Drag and drop on the backlog", type: "story", priority: "high", points: 5, assignee: "Priya Nair" },
      {
        number: 9,
        title: "Retry failed attachment uploads",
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
    cards: [
      { number: 11, title: "Six-box code input with paste support", type: "story", priority: "medium", points: 3, assignee: "Priya Nair" },
    ],
  },
  {
    status: "done",
    bar: "border-status-done-bar",
    cards: [{ number: 4, title: "Connect the SMTP server", type: "task", priority: "medium", points: 1, assignee: "Sam Lee" }],
  },
];

function Container({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-[1120px] px-5", className)} {...props} />;
}

function SectionHeading({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex max-w-[640px] flex-col gap-2">
      <p className="text-[11px] font-semibold tracking-wide text-primary-strong uppercase">{eyebrow}</p>
      <h2 id={id} className="text-xl font-semibold md:text-[28px] md:leading-tight">
        {title}
      </h2>
      {children ? <p className="text-base text-muted-foreground">{children}</p> : null}
    </div>
  );
}

function SiteHeader() {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  return (
    <header className="border-b border-border bg-background">
      <Container className="flex h-14 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/40">
          <Image src="/logo.svg" alt="" aria-hidden="true" width={24} height={24} className="size-6" priority />
          <span className="text-base font-semibold">{t("appName")}</span>
        </Link>
        <nav aria-label={t("nav.label")} className="hidden items-center gap-1 md:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="#features">{t("nav.features")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#plan">{t("nav.plan")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#platform">{t("nav.platform")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#self-hosting">{t("nav.selfHosting")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#access">{t("nav.access")}</Link>
          </Button>
        </nav>
        <Button asChild size="sm">
          <Link href="/login">{ta("signIn")}</Link>
        </Button>
      </Container>
    </header>
  );
}

function BoardPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  return (
    // Decorative product sketch: the surrounding copy carries the meaning, so hide it from assistive tech.
    <div aria-hidden="true" className="rounded-xl border border-border bg-muted p-3 md:p-4">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-base font-semibold">{t("preview.sprintName", { number: 4 })}</span>
        <span className="text-xs text-muted-foreground">{t("preview.sprintMeta")}</span>
        <Lozenge tone="progress" className="ml-auto">
          {te("sprintState.active")}
        </Lozenge>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PREVIEW_COLUMNS.map((col) => (
          <div key={col.status} className={`flex flex-col gap-2.5 border-t-[3px] pt-2 ${col.bar}`}>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold">{te(`issueStatus.${col.status}`)}</span>
              <span className="text-muted-foreground">{col.cards.length}</span>
            </div>
            {col.cards.map((card) => (
              <div key={card.number} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
                <p className="line-clamp-2 text-sm font-medium">{card.title}</p>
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
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Hero() {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  return (
    <section aria-labelledby="hero-title" className="border-b border-border">
      <Container className="flex flex-col gap-10 py-12 md:py-20">
        <div className="flex max-w-[720px] flex-col gap-5">
          <Lozenge tone="neutral" className="self-start">
            {t("hero.badge")}
          </Lozenge>
          <h1 id="hero-title" className="text-[32px] leading-[1.15] font-semibold tracking-tight md:text-[48px]">
            {t("hero.title")}
          </h1>
          <p className="text-lg text-muted-foreground md:text-xl">{t("hero.description")}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/login">{ta("signIn")}</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="#features">{t("hero.secondaryCta")}</Link>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("hero.inviteNote")}</p>
        </div>
        <BoardPreview />
      </Container>
    </section>
  );
}

function Features() {
  const t = useTranslations("landing");
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-4 border-b border-border">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <SectionHeading id="features-title" eyebrow={t("nav.features")} title={t("features.title")}>
          {t("features.description")}
        </SectionHeading>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, key }) => (
            <li key={key} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary-subtle text-primary-strong">
                <Icon className="size-4" />
              </span>
              <h3 className="text-base font-semibold">{t(`features.items.${key}.title`)}</h3>
              <p className="text-sm text-muted-foreground">{t(`features.items.${key}.body`)}</p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/** Decorative roadmap + reports sketches (copy around them carries the meaning). */
function PlanPreview() {
  const t = useTranslations("landing");
  const te = useTranslations("enums");
  return (
    <div aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{t("plan.releases")}</p>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="flex w-32 shrink-0 flex-col">
              <span className="truncate text-sm font-medium">{t("plan.releaseLaunch")}</span>
              <span className="text-xs text-muted-foreground">{t("plan.releaseLaunchDates")}</span>
            </div>
            <div className="relative h-5 flex-1 rounded-md bg-muted">
              <div className="absolute top-1 left-[8%] h-3 w-[58%] rounded-full bg-status-progress-bar" />
            </div>
            <Lozenge tone="progress">{te("releaseState.active")}</Lozenge>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex w-32 shrink-0 flex-col">
              <span className="truncate text-sm font-medium">{t("plan.releaseNext")}</span>
              <span className="text-xs text-muted-foreground">{t("plan.releaseNextDates")}</span>
            </div>
            <div className="relative h-5 flex-1 rounded-md bg-muted">
              <div className="absolute top-1 left-[38%] h-3 w-[46%] rounded-full bg-rail" />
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

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-semibold">{t("plan.velocity")}</p>
        <div className="mt-3 flex h-20 items-end gap-2" aria-hidden="true">
          {[38, 52, 44, 66, 58].map((height) => (
            <div key={height} className="w-full rounded-t-sm bg-primary" style={{ height: `${height}%` }} />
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
        <div className="mt-2 flex flex-col divide-y divide-border">
          {[
            {
              number: 12,
              title: "Review invite email wording",
              type: "task" as IssueType,
              tone: "neutral" as const,
              labelKey: "todo" as const,
            },
            {
              number: 8,
              title: "Drag and drop on the backlog",
              type: "story" as IssueType,
              tone: "progress" as const,
              labelKey: "in_progress" as const,
            },
          ].map((row) => (
            <div key={row.number} className="flex h-9 items-center gap-2 text-sm">
              <TypeDot type={row.type} />
              <IssueKey projectKey="DEMO" number={row.number} />
              <span className="min-w-0 flex-1 truncate">{row.title}</span>
              <span className="text-xs text-muted-foreground">{t("plan.points", { done: 16, total: 24 })}</span>
              <Lozenge tone={row.tone}>{te(`issueStatus.${row.labelKey}`)}</Lozenge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Plan() {
  const t = useTranslations("landing");
  return (
    <section id="plan" aria-labelledby="plan-title" className="scroll-mt-4 border-b border-border">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <div className="grid items-end gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <SectionHeading id="plan-title" eyebrow={t("plan.eyebrow")} title={t("plan.title")}>
            {t("plan.description")}
          </SectionHeading>
        </div>
        <PlanPreview />
      </Container>
    </section>
  );
}

function PlatformPreview() {
  const t = useTranslations("landing");
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="rounded-xl border border-border bg-card p-4 font-mono text-xs leading-relaxed">
        <p className="break-all">
          <span className="text-primary-strong">$</span> {t("platform.codeRequest")}
        </p>
        <p className="mt-2 break-all text-muted-foreground">{t("platform.codeResponse")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-4">
        <Lozenge tone="progress">{t("platform.ruleWhen")}</Lozenge>
        <span className="text-muted-foreground">→</span>
        <Lozenge>{t("platform.ruleCondition")}</Lozenge>
        <span className="text-muted-foreground">→</span>
        <Lozenge tone="done">{t("platform.ruleThen")}</Lozenge>
      </div>
    </div>
  );
}

function Platform() {
  const t = useTranslations("landing");
  const items = ["api", "tokens", "webhooks", "automations"] as const;
  return (
    <section id="platform" aria-labelledby="platform-title" className="scroll-mt-4 border-b border-border bg-muted">
      <Container className="grid gap-8 py-12 md:grid-cols-2 md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="platform-title" eyebrow={t("platform.eyebrow")} title={t("platform.title")}>
            {t("platform.description")}
          </SectionHeading>
          <ul className="flex flex-col gap-3">
            {items.map((key) => (
              <li key={key} className="flex gap-3 text-sm">
                <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t(`platform.items.${key}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <PlatformPreview />
      </Container>
    </section>
  );
}

function Keyboard() {
  const t = useTranslations("landing");
  return (
    <section aria-labelledby="keyboard-title" className="border-b border-border bg-muted">
      <Container className="flex flex-col gap-6 py-12 md:flex-row md:items-center md:justify-between md:py-14">
        <div className="flex max-w-[460px] flex-col gap-2">
          <h2 id="keyboard-title" className="flex items-center gap-2 text-xl font-semibold">
            <Command className="size-4 text-rail-foreground" aria-hidden="true" />
            {t("keyboard.title")}
          </h2>
          <p className="text-base text-muted-foreground">{t("keyboard.description")}</p>
        </div>
        <ul className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3">
          {SHORTCUTS.map(({ keys, key }) => (
            <li key={key} className="flex items-center gap-2 text-sm">
              <span className="flex gap-1">
                {keys.map((k) => (
                  <Kbd key={k}>{k}</Kbd>
                ))}
              </span>
              <span className="text-muted-foreground">{t(`keyboard.shortcuts.${key}`)}</span>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function SelfHosting() {
  const t = useTranslations("landing");
  return (
    <section id="self-hosting" aria-labelledby="self-hosting-title" className="scroll-mt-4 border-b border-border">
      <Container className="grid gap-8 py-12 md:grid-cols-2 md:gap-12 md:py-16">
        <SectionHeading id="self-hosting-title" eyebrow={t("nav.selfHosting")} title={t("selfHosting.title")}>
          {t("selfHosting.description")}
        </SectionHeading>
        <ul className="flex flex-col gap-3">
          {SELF_HOSTING_KEYS.map((key) => (
            <li key={key} className="flex gap-3 text-sm">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{t(`selfHosting.items.${key}`)}</span>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Access() {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  return (
    <section id="access" aria-labelledby="access-title" className="scroll-mt-4 border-b border-border bg-muted">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <SectionHeading id="access-title" eyebrow={t("nav.access")} title={t("access.title")}>
          {t("access.description")}
        </SectionHeading>
        <ol className="grid gap-4 md:grid-cols-3">
          {ACCESS_STEPS.map((step, i) => (
            <li key={step} className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
              <span className="flex size-6 items-center justify-center rounded-full bg-primary-subtle font-mono text-xs font-medium text-primary-strong">
                {i + 1}
              </span>
              <h3 className="text-base font-semibold">{t(`access.steps.${step}.title`)}</h3>
              <p className="text-sm text-muted-foreground">{t(`access.steps.${step}.body`)}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <Link href="/login">{ta("signIn")}</Link>
          </Button>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="size-4" aria-hidden="true" />
            {t("access.securityNote")}
          </span>
        </div>
      </Container>
    </section>
  );
}

function SiteFooter() {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  return (
    <footer>
      <Container className="flex flex-wrap items-center justify-between gap-3 py-6 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <Image src="/logo.svg" alt="" aria-hidden="true" width={16} height={16} className="size-4" />
          {t("footer.note", { appName: t("appName") })}
        </span>
        <Link
          href="/login"
          className="rounded-md font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 outline-none"
        >
          {ta("signIn")}
        </Link>
      </Container>
    </footer>
  );
}

/** Public marketing page for logged-out visitors at `/`. Invitation only: sign in is the only call to action, never signup. */
export function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <Hero />
        <Features />
        <Plan />
        <Platform />
        <Keyboard />
        <SelfHosting />
        <Access />
      </main>
      <SiteFooter />
    </div>
  );
}
