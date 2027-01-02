import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { Button } from "@/components/ui/button";
import { env } from "@/lib/env";
import { cn } from "@/lib/utils";
import { HomeDiagram } from "./home-diagram";
import { Container } from "./sections";
import { SiteHeader } from "./site-header";

/** Copied from the README test table; update both together. */
const SCORES = { date: "2026-12-31", unit: "3,671", e2e: "308", coverage: "86.07%" };

/** Sample board in the hero band: column, then [message key, ticket number, initials]. */
const BOARD = [
  [
    "todo",
    [
      ["export", 21, "AK"],
      ["reminder", 22, "MS"],
    ],
  ],
  [
    "progress",
    [
      ["sso", 14, "RT"],
      ["search", 18, "AK"],
    ],
  ],
  [
    "done",
    [
      ["backups", 9, "MS"],
      ["japanese", 11, "RT"],
    ],
  ],
] as const;
/** The ticket the sample wiki page points to. */
const LINKED_TICKET = 14;
const ticketKey = (number: number) => `ENG-${number}`;

const STEPS = ["reach", "image", "run"] as const;
const TEAM = ["plan", "delivery", "docs", "people"] as const;
const BUILT = [
  "tickets",
  "search",
  "calendar",
  "reports",
  "automations",
  "integrations",
  "ai",
  "security",
  "personal",
  "importer",
] as const;
const CHOOSE = ["data", "invite", "language", "ai"] as const;
const AVOID = ["hosted", "editing", "offline", "signup"] as const;
const GUIDES = ["user-guide", "docker", "architecture", "runbook"] as const;

const H2 = "text-2xl font-semibold tracking-tight md:text-[34px] md:leading-tight";
const CTA = "h-12 px-6 text-base font-semibold";

function Section({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("scroll-mt-6", className)} {...props} />;
}

function Points({ title, items, className }: { title: string; items: string[]; className?: string }) {
  return (
    <div>
      <h2 className={cn(H2, "mb-6")}>{title}</h2>
      <ul className={className}>
        {items.map((item) => (
          <li key={item} className="border-t border-border py-4">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The hero band: a sprint board beside the wiki page that explains one of its tickets. */
function LinkedSketch() {
  const h = useTranslations("landing.home");
  return (
    <div className="bg-band text-band-foreground">
      <Container className="py-12 md:py-14">
        <div className="grid gap-5 text-foreground lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className="rounded-xl bg-muted p-5">
            <p className="mb-4 text-base font-semibold">{h("board.title")}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {BOARD.map(([column, cards]) => (
                <div key={column} className="flex flex-col gap-2.5">
                  <p className="text-xs font-semibold">{h(`board.${column}`)}</p>
                  {cards.map(([key, number, initials]) => (
                    <div
                      key={key}
                      className={cn(
                        "rounded-lg border bg-card p-3",
                        number === LINKED_TICKET ? "border-2 border-primary" : "border-border",
                      )}
                    >
                      <p className="text-sm">{h(`board.cards.${key}`)}</p>
                      <p className="mt-2 flex justify-between text-xs text-muted-foreground">
                        <span className="font-mono">{ticketKey(number)}</span>
                        <span>{initials}</span>
                      </p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-xl bg-card p-5">
            <p className="text-xs text-muted-foreground">{h("wiki.label")}</p>
            <p className="mt-3 text-xl font-semibold">{h("wiki.title")}</p>
            <p className="mt-3 text-base">{h("wiki.text")}</p>
            <p className="mt-3 text-base">
              {h.rich("wiki.tracked", {
                ticket: (chunks: React.ReactNode) => (
                  <span className="rounded-md border-2 border-primary px-1.5 py-0.5 font-mono text-sm font-semibold whitespace-nowrap">
                    {chunks}
                  </span>
                ),
              })}
            </p>
          </div>
        </div>
        <p className="mt-4 text-sm">{h("bandCaption")}</p>
      </Container>
    </div>
  );
}

/** Public marketing page for logged-out visitors at `/`. There is no public signup. */
export function LandingPage() {
  const t = useTranslations("landing");
  const h = useTranslations("landing.home");
  const appName = t("appName");
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <Container className="py-14 md:py-20">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-[80px] md:leading-[1.05]">{h("title")}</h1>
          <div className="mt-8 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
            <p className="max-w-[52ch] text-lg text-muted-foreground">{h("text")}</p>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Button asChild className={CTA}>
                <a href="#run">{h("runCta")}</a>
              </Button>
              <Button asChild variant="secondary" className={CTA}>
                <a href="#features">{h("builtCta")}</a>
              </Button>
            </div>
          </div>
        </Container>

        <LinkedSketch />

        <Container className="flex flex-col gap-20 py-16 md:gap-28 md:py-24">
          <Section id="run">
            <h2 className={cn(H2, "mb-6")}>{h("stepsTitle")}</h2>
            <ol className="grid gap-6 md:grid-cols-3">
              {STEPS.map((key) => (
                <li key={key} className="border-t-2 border-primary pt-3">
                  <h3 className="text-xl font-semibold">{h(`steps.${key}.title`)}</h3>
                  <p className="mt-1 text-muted-foreground">{h(`steps.${key}.text`)}</p>
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Button asChild className={CTA}>
                <a href={`mailto:${env.CONTACT_EMAIL}`}>{h("contact")}</a>
              </Button>
              <span className="text-muted-foreground">{env.CONTACT_EMAIL}</span>
            </div>
          </Section>

          <Section>
            <h2 className={cn(H2, "mb-6")}>{h("teamTitle")}</h2>
            <ul>
              {TEAM.map((key) => (
                <li key={key} className="grid gap-2 border-t border-border py-5 md:grid-cols-[232px_1fr] md:items-baseline">
                  <h3 className="text-lg font-semibold">{h(`team.${key}.title`)}</h3>
                  <p className="text-muted-foreground">{h(`team.${key}.text`)}</p>
                </li>
              ))}
            </ul>
          </Section>

          <Section id="features">
            <h2 className={cn(H2, "mb-6")}>{h("builtTitle")}</h2>
            <ul className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-5">
              {BUILT.map((key) => (
                <li key={key} className="border-t-2 border-foreground pt-3">
                  <h3 className="font-semibold">{h(`built.${key}.title`)}</h3>
                  <p className="mt-1 text-muted-foreground">{h(`built.${key}.text`)}</p>
                </li>
              ))}
            </ul>
          </Section>

          <Section className="grid gap-12 md:grid-cols-2 md:gap-9">
            <Points title={h("chooseTitle")} items={CHOOSE.map((k) => h(`choose.${k}`))} />
            <Points title={h("avoidTitle")} items={AVOID.map((k) => h(`avoid.${k}`))} className="text-muted-foreground" />
          </Section>

          <Section>
            <h2 className={H2}>{h("archTitle")}</h2>
            <p className="mt-2 mb-5 text-base text-muted-foreground">{h("archText")}</p>
            <HomeDiagram />
          </Section>

          <Section>
            <h2 className={cn(H2, "mb-6")}>{h("testsTitle")}</h2>
            <dl className="grid gap-6 sm:grid-cols-3">
              {(["unit", "e2e", "coverage"] as const).map((key) => (
                <div key={key} className="flex flex-col-reverse justify-end border-t-2 border-foreground pt-4">
                  <dt className="text-muted-foreground">{h(key)}</dt>
                  <dd className="text-5xl font-semibold text-primary">{SCORES[key]}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-5 text-muted-foreground">{h("testsNote", { date: SCORES.date })}</p>
          </Section>

          <Section>
            <h2 className={H2}>{h("feedbackTitle")}</h2>
            <p className="mt-2 text-base text-muted-foreground">{h("feedbackText")}</p>
          </Section>

          <Section className="rounded-xl bg-primary-subtle p-6 md:p-8">
            <h2 className={H2}>{h("docsTitle")}</h2>
            <p className="mt-2 text-base text-muted-foreground">{h("docsText")}</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {GUIDES.map((slug) => (
                <li key={slug}>
                  <Link href={`/docs/${slug}`} className="block h-full rounded-lg bg-card p-4 hover:underline">
                    <span className="block font-semibold text-primary-strong">{h(`guides.${slug}.title`)}</span>
                    <span className="mt-1 block text-muted-foreground">{h(`guides.${slug}.text`)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Button asChild className={cn(CTA, "mt-6")}>
              <Link href="/docs">{h("docsCta")}</Link>
            </Button>
          </Section>
        </Container>
      </main>
      <footer className="border-t border-border">
        <Container className="py-6 text-xs text-muted-foreground">{t("footer.note", { appName })}</Container>
      </footer>
    </div>
  );
}
