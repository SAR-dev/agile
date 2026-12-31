import {
  BookOpen,
  Bot,
  CalendarRange,
  ChartLine,
  Check,
  ClipboardCheck,
  Import,
  ListTodo,
  type LucideIcon,
  Plug,
  Search,
  ShieldCheck,
  Ticket,
  Users,
  X,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BrandLogo } from "@/components/system/branding";
import { Container } from "./sections";
import { SiteHeader } from "./site-header";

/** Copied from the README test table; update both together. */
const SCORES = { date: "2026-12-31", unit: "3,671", e2e: "308", coverage: "86.07%" };

const CHOOSE = ["data", "linked", "invite", "language", "ai"] as const;
const AVOID = ["hosted", "editing", "offline", "signup", "ai"] as const;
const PROBLEMS = [
  ["planning", CalendarRange],
  ["management", ClipboardCheck],
  ["documentation", BookOpen],
  ["team", Users],
] as const;
const BUILT: [key: string, icon: LucideIcon, wide?: boolean][] = [
  ["tickets", Ticket, true],
  ["search", Search],
  ["reports", ChartLine],
  ["automations", Zap, true],
  ["integrations", Plug, true],
  ["ai", Bot],
  ["security", ShieldCheck],
  ["personal", ListTodo],
  ["importer", Import],
];

const H2 = "mb-6 text-2xl font-semibold tracking-tight md:text-4xl";

function Points({ items, icon: Icon, tone }: { items: string[]; icon: LucideIcon; tone: string }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item} className="flex gap-3 border-t border-border py-3">
          <Icon aria-hidden className={`mt-1 size-4 shrink-0 ${tone}`} />
          {item}
        </li>
      ))}
    </ul>
  );
}

/** Public marketing page for logged-out visitors at `/`. There is no public signup. */
export function LandingPage() {
  const t = useTranslations("landing");
  const h = useTranslations("landing.home");
  const ta = useTranslations("auth");
  const appName = t("appName");
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <Container className="flex flex-col gap-20 py-16 md:gap-28 md:py-24">
          <section className="flex flex-col items-center gap-6 text-center">
            <h1 className="max-w-[16ch] text-4xl font-semibold tracking-tight text-balance md:text-7xl">{h("title")}</h1>
            <p className="max-w-[60ch] text-lg text-muted-foreground">{h("text", { appName })}</p>
          </section>

          <section aria-labelledby="problems-title">
            <h2 id="problems-title" className={`${H2} text-center`}>
              {h("problemsTitle")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PROBLEMS.map(([key, Icon]) => (
                <article key={key} className="rounded-lg border border-border bg-card p-5">
                  <Icon aria-hidden className="mb-3 size-6 text-primary" />
                  <h3 className="font-semibold">{h(`problems.${key}.title`)}</h3>
                  <p className="mt-1 text-muted-foreground">{h(`problems.${key}.text`)}</p>
                </article>
              ))}
            </div>
          </section>

          <div className="grid gap-12 md:grid-cols-2">
            <section>
              <h2 className={H2}>{h("chooseTitle")}</h2>
              <Points items={CHOOSE.map((k) => h(`choose.${k}`))} icon={Check} tone="text-primary" />
            </section>
            <section>
              <h2 className={H2}>{h("avoidTitle")}</h2>
              <Points items={AVOID.map((k) => h(`avoid.${k}`))} icon={X} tone="text-muted-foreground" />
            </section>
          </div>

          <section>
            <h2 className={H2}>{h("builtTitle")}</h2>
            <div className="grid gap-3 md:grid-cols-4">
              {BUILT.map(([key, Icon, wide]) => (
                <article key={key} className={`rounded-lg border border-border bg-card p-5 ${wide ? "md:col-span-2" : ""}`}>
                  <Icon aria-hidden className="mb-3 size-5 text-primary" />
                  <h3 className="font-semibold">{h(`built.${key}.title`)}</h3>
                  <p className="mt-1 text-muted-foreground">{h(`built.${key}.text`)}</p>
                </article>
              ))}
            </div>
          </section>

          <section>
            <h2 className={H2}>{h("testsTitle")}</h2>
            <dl className="grid gap-6 sm:grid-cols-3">
              {(["unit", "e2e", "coverage"] as const).map((key) => (
                <div key={key} className="flex flex-col-reverse justify-end">
                  <dt>{h(key)}</dt>
                  <dd className="text-5xl font-semibold text-primary">{SCORES[key]}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-muted-foreground">{h("testsNote", { date: SCORES.date })}</p>
          </section>
        </Container>
      </main>
      <footer className="border-t border-border">
        <Container className="flex flex-wrap items-center justify-between gap-3 py-6 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <BrandLogo size={16} />
            {t("footer.note", { appName })}
          </span>
          <span className="flex gap-4">
            <Link href="/docs">{t("footer.docs")}</Link>
            <Link href="/showcase">{t("nav.showcase")}</Link>
            <Link href="/login">{ta("signIn")}</Link>
          </span>
        </Container>
      </footer>
    </div>
  );
}
