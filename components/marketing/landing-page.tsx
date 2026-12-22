import Link from "next/link";
import { useTranslations } from "next-intl";
import { BrandLink } from "@/components/shell/site-navbar";
import { BrandLogo } from "@/components/system/branding";
import { LanguageSwitcher } from "@/components/system/language-switcher";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { Carousel } from "./carousel";
import { RICH } from "./highlight";
import { Guardrails, Migrate, Security, Uploads } from "./highlights";
import { PauseButton } from "./motion";
import { PlanToReport } from "./plan-to-report";
import { Container, Glance, RunLocally, SelfHosting } from "./sections";
import { WikiShowcase } from "./wiki-showcase";

const CONTACT = "mailto:sayedarrafi.bd@gmail.com";

function SiteHeader() {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  return (
    <header className="border-b border-border bg-background">
      <Container className="flex h-14 items-center justify-between gap-4">
        <BrandLink />
        <nav aria-label={t("nav.label")} className="hidden items-center gap-1 lg:flex">
          {(["wiki", "features", "self-hosting"] as const).map((id) => (
            <Button key={id} asChild variant="ghost" size="sm">
              <Link href={`#${id}`}>{t(`nav.${id === "self-hosting" ? "selfHosting" : id}`)}</Link>
            </Button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <Button asChild size="sm">
            <Link href="/login">{ta("signIn")}</Link>
          </Button>
        </div>
      </Container>
    </header>
  );
}

/** On a demo instance (DEMO_MODE) the first action is signing in; otherwise it is contacting us. */
function Hero({ demo }: { demo: boolean }) {
  const t = useTranslations("landing");
  return (
    <section aria-labelledby="hero-title" className="border-b border-border bg-linear-to-b from-primary-subtle to-background">
      <Container className="flex flex-col gap-10 py-12 md:py-20">
        <div className="mx-auto flex max-w-[820px] flex-col items-center gap-5 text-center">
          <Lozenge tone="neutral">{t("hero.badge")}</Lozenge>
          <h1 id="hero-title" className="text-[34px] leading-[1.12] font-semibold tracking-tight text-balance md:text-[56px]">
            {t("hero.title")}
          </h1>
          <p className="max-w-[640px] text-lg text-pretty text-muted-foreground md:text-xl">{t.rich("hero.description", RICH)}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {demo ? (
              <Button asChild>
                <Link href="/login">{t("demo.cta")}</Link>
              </Button>
            ) : null}
            <Button asChild variant={demo ? "secondary" : "default"}>
              <a href={CONTACT}>{t("hero.contact")}</a>
            </Button>
            <Button asChild variant="secondary">
              <Link href="#run-locally">{t("hero.runIt")}</Link>
            </Button>
          </div>
          {demo ? <p className="text-sm text-muted-foreground">{t("demo.note")}</p> : null}
        </div>
        <div className="mx-auto w-full max-w-[920px]">
          <Carousel />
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
          <BrandLogo size={16} />
          {t("footer.note", { appName: t("appName") })}
        </span>
        <span className="flex items-center gap-4">
          <Link
            href="/docs/docker"
            className="rounded-md font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {t("footer.docs")}
          </Link>
          <Link
            href="/login"
            className="rounded-md font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {ta("signIn")}
          </Link>
        </span>
      </Container>
    </footer>
  );
}

/** Public marketing page for logged-out visitors at `/`. There is no public signup. */
export function LandingPage({ demo = false }: { demo?: boolean }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <Hero demo={demo} />
        <Glance />
        <WikiShowcase />
        <PlanToReport />
        <Guardrails />
        <Uploads />
        <SelfHosting />
        <Security />
        <Migrate />
        <RunLocally demo={demo} contact={CONTACT} />
      </main>
      <SiteFooter />
      <PauseButton />
    </div>
  );
}
