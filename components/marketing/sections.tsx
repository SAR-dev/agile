import {
  Bell,
  BookOpen,
  Braces,
  Command,
  Container as ContainerIcon,
  DatabaseBackup,
  Download,
  Gauge,
  KanbanSquare,
  KeyRound,
  Languages,
  ListTodo,
  Mail,
  MailCheck,
  Plug,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Webhook,
  Workflow,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import {
  AiChipGraphic,
  BoardGraphic,
  ConfigureChipGraphic,
  InstallChipGraphic,
  IssuesChipGraphic,
  LanguagesChipGraphic,
  NotificationsChipGraphic,
  PlatformChipGraphic,
  ReportsChipGraphic,
  SearchGraphic,
  SprintGraphic,
  WikiGraphic,
} from "./feature-graphics";
import { AccessPreview, PlanPreview, PlatformPreview, StackPreview } from "./previews";

function Container({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-[1120px] px-5", className)} {...props} />;
}

function SectionHeading({ id, eyebrow, title, children }: { id: string; eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="reveal-rise flex max-w-[640px] flex-col gap-2">
      <p className="text-[11px] font-semibold tracking-wide text-primary-strong uppercase">{eyebrow}</p>
      <h2 id={id} className="text-xl font-semibold md:text-[28px] md:leading-tight">
        {title}
      </h2>
      {children ? <p className="text-base text-muted-foreground">{children}</p> : null}
    </div>
  );
}

type IconComponent = React.ComponentType<{ className?: string }>;

type FeatureKey =
  | "board"
  | "backlog"
  | "wiki"
  | "issues"
  | "search"
  | "notifications"
  | "reports"
  | "configure"
  | "platform"
  | "ai"
  | "languages"
  | "installable";

/** Bento cards: a large sketch of the real product above a short title and one line. Widths are columns of a 6-column grid. */
const FEATURED_FEATURES: { icon: IconComponent; key: FeatureKey; graphic: React.ComponentType; className: string }[] = [
  { icon: KanbanSquare, key: "board", graphic: BoardGraphic, className: "md:col-span-2 lg:col-span-4" },
  { icon: Search, key: "search", graphic: SearchGraphic, className: "lg:col-span-2" },
  { icon: ListTodo, key: "backlog", graphic: SprintGraphic, className: "lg:col-span-2" },
  { icon: BookOpen, key: "wiki", graphic: WikiGraphic, className: "md:col-span-2 lg:col-span-4" },
];

/** Chips: a tiny graphic and a short title. The one-line description stays available to assistive tech. */
const FEATURE_CHIPS: { icon: IconComponent; key: FeatureKey; graphic: React.ComponentType }[] = [
  { icon: Timer, key: "issues", graphic: IssuesChipGraphic },
  { icon: Bell, key: "notifications", graphic: NotificationsChipGraphic },
  { icon: SlidersHorizontal, key: "configure", graphic: ConfigureChipGraphic },
  { icon: Gauge, key: "reports", graphic: ReportsChipGraphic },
  { icon: Braces, key: "platform", graphic: PlatformChipGraphic },
  { icon: Sparkles, key: "ai", graphic: AiChipGraphic },
  { icon: Languages, key: "languages", graphic: LanguagesChipGraphic },
  { icon: Download, key: "installable", graphic: InstallChipGraphic },
];

const GLANCE: { icon: IconComponent; key: "docker" | "languages" | "invite" | "api" }[] = [
  { icon: ContainerIcon, key: "docker" },
  { icon: Languages, key: "languages" },
  { icon: MailCheck, key: "invite" },
  { icon: Braces, key: "api" },
];

const PLATFORM_ICONS: Record<(typeof PLATFORM_KEYS)[number], IconComponent> = {
  api: Braces,
  tokens: KeyRound,
  webhooks: Webhook,
  automations: Workflow,
  integrations: Plug,
};

const SELF_HOSTING_ICONS: Record<(typeof SELF_HOSTING_KEYS)[number], IconComponent> = {
  docker: ContainerIcon,
  search: Search,
  backups: DatabaseBackup,
  edge: ShieldCheck,
};

const SHORTCUTS: { keys: string[]; key: ShortcutKey }[] = [
  { keys: ["⌘K"], key: "search" },
  { keys: ["C"], key: "createIssue" },
  { keys: ["G", "B"], key: "goToBoard" },
  { keys: ["G", "I"], key: "goToIssues" },
  { keys: ["G", "W"], key: "goToWiki" },
];

type ShortcutKey = "search" | "createIssue" | "goToBoard" | "goToIssues" | "goToWiki";

const SELF_HOSTING_KEYS = ["docker", "search", "backups", "edge"] as const;

const PLATFORM_KEYS = ["api", "tokens", "webhooks", "automations", "integrations"] as const;

const ACCESS_STEPS = ["invite", "accept", "signIn"] as const;

/** Four facts under the hero, so the value is clear before anyone scrolls. */
export function Glance() {
  const t = useTranslations("landing");
  return (
    <section className="border-b border-border bg-muted">
      <Container className="py-4">
        <ul className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-4">
          {GLANCE.map(({ icon: Icon, key }, i) => (
            <li key={key} style={{ animationDelay: `${i * 90}ms` }} className="reveal-rise flex items-center gap-2 text-sm font-medium">
              <span className="feature-bob inline-flex shrink-0" style={{ animationDelay: `${i * 350}ms` }}>
                <Icon className="size-4 text-primary" aria-hidden="true" />
              </span>
              {t(`glance.${key}`)}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

export function Features() {
  const t = useTranslations("landing");
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-4 border-b border-border">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <SectionHeading id="features-title" eyebrow={t("nav.features")} title={t("features.title")}>
          {t("features.description")}
        </SectionHeading>
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
          {FEATURED_FEATURES.map(({ icon: Icon, key, graphic: Graphic, className }, i) => (
            <li
              key={key}
              style={{ animationDelay: `${i * 110}ms` }}
              className={cn("reveal-rise flex flex-col gap-4 rounded-lg border border-border bg-card p-4", className)}
            >
              <Graphic />
              <div className="flex items-start gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary-strong">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h3 className="text-lg leading-snug font-semibold">{t(`features.items.${key}.title`)}</h3>
                  <p className="text-sm text-muted-foreground">{t(`features.items.${key}.body`)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {FEATURE_CHIPS.map(({ icon: Icon, key, graphic: Graphic }, i) => (
            <li
              key={key}
              style={{ animationDelay: `${i * 60}ms` }}
              className="reveal-rise flex flex-col gap-3 rounded-lg border border-border bg-card p-3"
            >
              <Graphic />
              <div className="flex items-center gap-2">
                <Icon className="size-4 shrink-0 text-primary-strong" aria-hidden="true" />
                <h3 className="text-base leading-snug font-semibold">{t(`features.items.${key}.title`)}</h3>
              </div>
              <p className="sr-only">{t(`features.items.${key}.body`)}</p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

/** Decorative roadmap + reports sketches (copy around them carries the meaning). */
export function Plan() {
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

export function Platform() {
  const t = useTranslations("landing");
  return (
    <section id="platform" aria-labelledby="platform-title" className="scroll-mt-4 border-b border-border bg-muted">
      <Container className="grid gap-8 py-12 md:grid-cols-2 md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="platform-title" eyebrow={t("platform.eyebrow")} title={t("platform.title")}>
            {t("platform.description")}
          </SectionHeading>
          <ul className="grid gap-2 sm:grid-cols-2">
            {PLATFORM_KEYS.map((key) => {
              const Icon = PLATFORM_ICONS[key];
              return (
                <li key={key} className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm">
                  <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{t(`platform.items.${key}`)}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <PlatformPreview />
      </Container>
    </section>
  );
}

export function Keyboard() {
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
          {SHORTCUTS.map(({ keys, key }, i) => (
            <li key={key} style={{ animationDelay: `${i * 110}ms` }} className="reveal-pop flex items-center gap-2 text-sm">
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

export function SelfHosting() {
  const t = useTranslations("landing");
  return (
    <section id="self-hosting" aria-labelledby="self-hosting-title" className="scroll-mt-4 border-b border-border">
      <Container className="grid gap-8 py-12 md:grid-cols-2 md:items-center md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="self-hosting-title" eyebrow={t("nav.selfHosting")} title={t("selfHosting.title")}>
            {t("selfHosting.description")}
          </SectionHeading>
          <ul className="grid gap-2 sm:grid-cols-2">
            {SELF_HOSTING_KEYS.map((key) => {
              const Icon = SELF_HOSTING_ICONS[key];
              return (
                <li key={key} className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm">
                  <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{t(`selfHosting.items.${key}`)}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <StackPreview />
      </Container>
    </section>
  );
}

export function Access() {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  return (
    <section id="access" aria-labelledby="access-title" className="scroll-mt-4 border-b border-border bg-muted">
      <Container className="grid gap-8 py-12 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] md:items-start md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="access-title" eyebrow={t("nav.access")} title={t("access.title")}>
            {t("access.description")}
          </SectionHeading>
          <ol className="flex flex-col gap-2">
            {ACCESS_STEPS.map((step, i) => (
              <li key={step} className="flex gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-subtle font-mono text-xs font-medium text-primary-strong">
                  {i + 1}
                </span>
                <span className="flex flex-col gap-0.5">
                  <h3 className="text-sm font-semibold">{t(`access.steps.${step}.title`)}</h3>
                  <p className="text-sm text-muted-foreground">{t(`access.steps.${step}.body`)}</p>
                </span>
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
        </div>
        <AccessPreview />
      </Container>
    </section>
  );
}

/** Last step before the footer: anyone without an invite can email to ask for one (mailto button). */
export function RequestAccess() {
  const t = useTranslations("landing");
  return (
    <section id="request-access" aria-labelledby="request-access-title" className="scroll-mt-4 border-b border-border">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <SectionHeading id="request-access-title" eyebrow={t("requestAccess.eyebrow")} title={t("requestAccess.title")}>
          {t("requestAccess.description")}
        </SectionHeading>
        <div className="flex flex-wrap items-center gap-3">
          <Button asChild>
            <a href={`mailto:${t("requestAccess.email")}?subject=${encodeURIComponent(t("requestAccess.subject"))}`}>
              <Mail className="size-4" aria-hidden="true" />
              {t("requestAccess.button")}
            </a>
          </Button>
          <span className="text-sm text-muted-foreground">{t("requestAccess.email")}</span>
        </div>
      </Container>
    </section>
  );
}

export { Container };
