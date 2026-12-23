import dynamic from "next/dynamic";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BrandLink } from "@/components/shell/site-navbar";
import { BrandLogo } from "@/components/system/branding";
import { LanguageSwitcher } from "@/components/system/language-switcher";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { DEMO_HREF, DemoInvite, DemoStrip } from "./demo-prompt";
import { BoardPreview } from "./hero-board";
import { RICH } from "./highlight";
import { Ai, Brand, Guardrails, Meetings, Migrate, MyDay, Security, Uploads, Wiki } from "./highlights";
import { PauseButton } from "./motion";
import { Container, Features, GitWiki, Glance, Plan, Platform, RunLocally, SelfHosting } from "./sections";

// The keyboard demo pulls in motion/react; load it lazily so the landing
// page's initial bundle stays lean.
const Keyboard = dynamic(() => import("./keyboard").then((mod) => mod.Keyboard), {
  loading: () => <div aria-hidden="true" className="h-40" />,
});

// The try-the-editor demo pulls in TipTap; load it lazily like the keyboard demo.
const TryEditor = dynamic(() => import("./try-editor").then((mod) => mod.TryEditor), {
  loading: () => <div aria-hidden="true" className="h-[480px]" />,
});

function SiteHeader({ demo }: { demo: boolean }) {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  return (
    <header className="border-b border-border bg-background">
      <Container className="flex h-14 items-center justify-between gap-4">
        <BrandLink />
        <nav aria-label={t("nav.label")} className="hidden items-center gap-1 lg:flex">
          <Button asChild variant="ghost" size="sm">
            <Link href="/docs">{t("nav.docs")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#features">{t("nav.features")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#wiki">{t("nav.wiki")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#ai">{t("nav.ai")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#security">{t("nav.security")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#self-hosting">{t("nav.selfHosting")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#brand">{t("nav.brand")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="#run-locally">{t("nav.runLocally")}</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="/showcase">{t("nav.showcase")}</Link>
          </Button>
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          {/* In demo mode both "sign in" and "try the demo" lead to /login, so one button does both. */}
          <Button asChild size="sm">
            <Link href={demo ? DEMO_HREF : "/login"}>{demo ? t("demo.headerCta") : ta("signIn")}</Link>
          </Button>
        </div>
      </Container>
    </header>
  );
}

function Hero({ demo }: { demo: boolean }) {
  const t = useTranslations("landing");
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
          <p className="text-lg text-muted-foreground md:text-xl">{t.rich("hero.description", RICH)}</p>
          <div className="flex flex-wrap items-center gap-3">
            {demo ? (
              <Button asChild>
                <Link href={DEMO_HREF}>{t("demo.cta")}</Link>
              </Button>
            ) : null}
            <Button asChild variant={demo ? "secondary" : "default"}>
              <Link href="#run-locally">{t("hero.primaryCta")}</Link>
            </Button>
            <Button asChild variant="secondary">
              <Link href="#features">{t("hero.secondaryCta")}</Link>
            </Button>
            <Link
              href="/showcase"
              className="rounded-md text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              {t("nav.showcase")} →
            </Link>
          </div>
          <p className="text-xs text-muted-foreground">{t(demo ? "demo.note" : "hero.inviteNote")}</p>
        </div>
        <BoardPreview />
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
            href="/docs"
            className="rounded-md font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {t("footer.docs")}
          </Link>
          <Link
            href="/showcase"
            className="rounded-md font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {t("nav.showcase")}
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

/** Public marketing page for logged-out visitors at `/`. There is no public signup: sign in and run-it-locally are the only calls to action, plus the live demo while demo mode is on. */
export function LandingPage({ demo = false }: { demo?: boolean }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {demo ? <DemoStrip /> : null}
      <SiteHeader demo={demo} />
      <main>
        <Hero demo={demo} />
        <Glance />
        <Features />
        <TryEditor />
        <GitWiki />
        <Plan />
        <MyDay />
        <Meetings />
        <Guardrails />
        <Keyboard />
        <Wiki />
        <Ai />
        <Security />
        <Platform />
        <Migrate />
        <Uploads />
        <SelfHosting />
        <Brand />
        <RunLocally />
        {demo ? <DemoInvite /> : null}
      </main>
      <SiteFooter />
      <PauseButton />
    </div>
  );
}
