import {
  Bell,
  Braces,
  CalendarDays,
  Check,
  Container as ContainerIcon,
  DatabaseBackup,
  GitCompare,
  GitMerge,
  Hash,
  History,
  Inbox,
  KanbanSquare,
  KeyRound,
  Languages,
  ListChecks,
  ListFilter,
  ListTodo,
  Plug,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  TrendingDown,
  Webhook,
  Workflow,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { cn } from "@/lib/utils";
import { ArchitectureDiagram } from "./architecture-diagram";
import { RICH } from "./highlight";
import {
  BaselinesChipGraphic,
  BoardGraphic,
  BurndownGraphic,
  CalendarChipGraphic,
  ConfigureChipGraphic,
  FieldsChipGraphic,
  FiltersChipGraphic,
  NotificationsChipGraphic,
  PlanPreview,
  PlatformPreview,
  SearchGraphic,
  SprintGraphic,
  TicketsChipGraphic,
  TriageGraphic,
  WorklogsChipGraphic,
} from "./lazy-graphics";
import { RoadmapDemo } from "./roadmap-demo";

function Container({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-[1120px] px-5", className)} {...props} />;
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}) {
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

type IconComponent = React.ComponentType<{ className?: string }>;

type FeatureKey =
  | "board"
  | "backlog"
  | "burndown"
  | "triage"
  | "search"
  | "tickets"
  | "notifications"
  | "filters"
  | "configure"
  | "fields"
  | "calendar"
  | "worklogs"
  | "baselines";

/** Bento cards: a large sketch of the real product above a short title and one line. Widths are columns of a 6-column grid. */
const FEATURED_FEATURES: { icon: IconComponent; key: FeatureKey; graphic: React.ComponentType; className: string }[] = [
  { icon: KanbanSquare, key: "board", graphic: BoardGraphic, className: "md:col-span-2 lg:col-span-4" },
  { icon: Search, key: "search", graphic: SearchGraphic, className: "lg:col-span-2" },
  { icon: ListTodo, key: "backlog", graphic: SprintGraphic, className: "lg:col-span-2" },
  { icon: TrendingDown, key: "burndown", graphic: BurndownGraphic, className: "lg:col-span-2" },
  { icon: Inbox, key: "triage", graphic: TriageGraphic, className: "lg:col-span-2" },
];

/** Chips: a tiny graphic and a short title. The one-line description stays available to assistive tech. */
const FEATURE_CHIPS: { icon: IconComponent; key: FeatureKey; graphic: React.ComponentType }[] = [
  { icon: ListChecks, key: "tickets", graphic: TicketsChipGraphic },
  { icon: Bell, key: "notifications", graphic: NotificationsChipGraphic },
  { icon: SlidersHorizontal, key: "configure", graphic: ConfigureChipGraphic },
  { icon: ListFilter, key: "filters", graphic: FiltersChipGraphic },
  { icon: Hash, key: "fields", graphic: FieldsChipGraphic },
  { icon: CalendarDays, key: "calendar", graphic: CalendarChipGraphic },
  { icon: Timer, key: "worklogs", graphic: WorklogsChipGraphic },
  { icon: GitCompare, key: "baselines", graphic: BaselinesChipGraphic },
];

const EXTRAS = ["ai", "planning", "team", "discussions", "automation", "files"] as const;

const GLANCE: { icon: IconComponent; key: "docker" | "languages" | "ai" }[] = [
  { icon: ContainerIcon, key: "docker" },
  { icon: Languages, key: "languages" },
  { icon: Sparkles, key: "ai" },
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

const SELF_HOSTING_KEYS = ["docker", "search", "backups", "edge"] as const;

const PLATFORM_KEYS = ["api", "tokens", "webhooks", "automations", "integrations"] as const;

/** Three facts under the hero, so the value is clear before anyone scrolls. */
export function Glance() {
  const t = useTranslations("landing");
  return (
    <section className="border-b border-border bg-muted">
      <Container className="py-6">
        <ul className="grid gap-4 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border">
          {GLANCE.map(({ icon: Icon, key }) => (
            <li key={key} className="flex items-center gap-3 md:px-6 md:first:pl-0 md:last:pr-0">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary-strong">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-base font-semibold">{t(`glance.${key}.title`)}</span>
                <span className="text-sm text-muted-foreground">{t(`glance.${key}.body`)}</span>
              </span>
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
          {t.rich("features.description", RICH)}
        </SectionHeading>
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
          {FEATURED_FEATURES.map(({ icon: Icon, key, graphic: Graphic, className }) => (
            <li key={key} className={cn("flex flex-col gap-4 rounded-lg border border-border bg-card p-4", className)}>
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
          {FEATURE_CHIPS.map(({ icon: Icon, key, graphic: Graphic }) => (
            <li
              key={key}
              className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3 motion-safe:[&>*:first-child>*]:transition-transform motion-safe:[&:hover>*:first-child>*]:-translate-y-0.5"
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
        <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
          {EXTRAS.map((key) => (
            <li key={key} className="flex items-start gap-2 text-sm font-medium">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
              {t(`story.${key}.title`)}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">{t("features.andMore")}</p>
      </Container>
    </section>
  );
}

/** Planning: the decorative roadmap + reports sketches, then the real roadmap (Gantt) from the showcase. */
export function Plan() {
  const t = useTranslations("landing");
  return (
    <section id="plan" aria-labelledby="plan-title" className="scroll-mt-4 border-b border-border bg-muted">
      <Container className="flex flex-col gap-8 py-12 md:py-16">
        <div className="grid items-end gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <SectionHeading id="plan-title" eyebrow={t("plan.eyebrow")} title={t("plan.title")}>
            {t.rich("plan.description", RICH)}
          </SectionHeading>
        </div>
        <PlanPreview />
        <RoadmapDemo />
      </Container>
    </section>
  );
}

export function Platform() {
  const t = useTranslations("landing");
  return (
    <section id="platform" aria-labelledby="platform-title" className="scroll-mt-4 border-b border-border">
      <Container className="grid gap-8 py-12 md:grid-cols-2 md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="platform-title" eyebrow={t("platform.eyebrow")} title={t("platform.title")}>
            {t.rich("platform.description", RICH)}
          </SectionHeading>
          <ul className="grid gap-2 sm:grid-cols-2">
            {PLATFORM_KEYS.map((key) => {
              const Icon = PLATFORM_ICONS[key];
              return (
                <li
                  key={key}
                  className={cn(
                    "flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm",
                    key === "integrations" && "sm:col-span-2",
                  )}
                >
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

export function SelfHosting() {
  const t = useTranslations("landing");
  return (
    <section id="self-hosting" aria-labelledby="self-hosting-title" className="scroll-mt-4 border-b border-border">
      <Container className="grid grid-cols-1 gap-8 py-12 md:grid-cols-2 md:items-center md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="self-hosting-title" eyebrow={t("nav.selfHosting")} title={t("selfHosting.title")}>
            {t.rich("selfHosting.description", RICH)}
          </SectionHeading>
          <ul className="grid gap-2 sm:grid-cols-2">
            {SELF_HOSTING_KEYS.map((key) => {
              const Icon = SELF_HOSTING_ICONS[key];
              return (
                <li key={key} className="group flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-sm">
                  <Icon
                    className="size-4 shrink-0 text-primary motion-safe:transition-transform motion-safe:group-hover:scale-125"
                    aria-hidden="true"
                  />
                  <span>{t(`selfHosting.items.${key}`)}</span>
                </li>
              );
            })}
          </ul>
        </div>
        <ArchitectureDiagram />
        <p className="text-sm text-muted-foreground md:col-span-2">{t("selfHosting.extras")}</p>
      </Container>
    </section>
  );
}

/** Decorative page name in the history sketch; sample content, never translated. */
const GIT_WIKI_PAGE = "onboarding.md";

/** Git-like wiki versioning: every publish is a commit, and the panel on the right is one page's history. */
export function GitWiki() {
  const t = useTranslations("landing");
  return (
    <section id="git-wiki" aria-labelledby="git-wiki-title" className="scroll-mt-4 border-b border-border">
      <Container className="grid grid-cols-1 gap-8 py-12 md:grid-cols-2 md:items-center md:gap-12 md:py-16">
        <div className="flex flex-col gap-6">
          <SectionHeading id="git-wiki-title" eyebrow={t("nav.wiki")} title={t("gitWikiTitle")}>
            {t.rich("gitWikiHint", RICH)}
          </SectionHeading>
          <ul className="grid gap-2 sm:grid-cols-2">
            {[
              { key: "gitWikiPointMerge", Icon: GitMerge },
              { key: "gitWikiPointConflict", Icon: Check },
              { key: "gitWikiPointRollback", Icon: RotateCcw },
              { key: "gitWikiPointHistory", Icon: History },
            ].map(({ key, Icon }) => (
              <li key={key} className="flex items-start gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm">
                <Icon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
        </div>
        {/* Decorative git-log sketch: a header, then the page's versions, newest first. The connector
            line is centred on the commit dots (px-6 + half of the 16px dot = 32px). */}
        <div aria-hidden="true" className="rounded-xl border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
            <span className="text-sm font-semibold">{t("gitWikiHistoryLabel")}</span>
            <span className="font-mono text-xs text-muted-foreground">{GIT_WIKI_PAGE}</span>
          </div>
          <ol className="relative flex flex-col px-6 py-4">
            <span className="absolute top-8 bottom-8 left-[31.5px] w-px bg-border" />
            {[
              { version: "v5", label: t("gitWikiMerged"), current: true },
              { version: "v4", label: t("gitWikiPublished"), current: false },
              { version: "v3", label: t("gitWikiEdited"), current: false },
              { version: "v2", label: t("gitWikiPublished"), current: false },
              { version: "v1", label: t("gitWikiCreated"), current: false },
            ].map(({ version, label, current }) => (
              <li key={version} className="relative flex items-center gap-3 py-2">
                <span
                  className={
                    current
                      ? "z-10 size-4 shrink-0 rounded-full bg-primary ring-4 ring-primary-subtle"
                      : "z-10 size-4 shrink-0 rounded-full border border-border-strong bg-card"
                  }
                />
                <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold">{version}</span>
                <span className={current ? "text-sm font-medium" : "text-sm text-muted-foreground"}>{label}</span>
              </li>
            ))}
          </ol>
        </div>
      </Container>
    </section>
  );
}

const STACK = ["Next.js", "TypeScript", "PostgreSQL", "Drizzle ORM", "Tailwind CSS", "S3-compatible storage", "Docker Compose"];
const INCLUDED = ["app", "docs", "tests", "deploy", "brand", "languages"] as const;

/** The buyer's section: what comes with the source. A solid band, so it stands apart from the feature sections. */
export function SourceCode() {
  const t = useTranslations("landing");
  return (
    <section id="source" aria-labelledby="source-title" className="scroll-mt-4 bg-primary text-primary-foreground">
      <Container className="grid gap-10 py-16 md:grid-cols-2 md:py-24">
        <div className="flex flex-col gap-4">
          <h2 id="source-title" className="text-[32px] leading-tight font-semibold tracking-tight md:text-[40px]">
            {t("source.title")}
          </h2>
          <p className="text-lg">{t("source.description")}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {STACK.map((name) => (
              <li key={name} className="rounded-md border border-primary-foreground/40 px-3 py-1 text-sm font-medium">
                {name}
              </li>
            ))}
          </ul>
        </div>
        <ul className="flex flex-col divide-y divide-primary-foreground/25">
          {INCLUDED.map((key) => (
            <li key={key} className="flex items-center gap-3 py-3 text-base">
              <Check className="size-5 shrink-0" aria-hidden="true" />
              {t(`source.items.${key}`)}
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}

export { Container };
