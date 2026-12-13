import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { BrandLink } from "@/components/shell/site-navbar";
import { LanguageSwitcher } from "@/components/system/language-switcher";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { BoardPreview } from "./previews";
import { Reveal } from "./reveal";
import { Access, Container, Features, Glance, Keyboard, Plan, Platform, RequestAccess, SelfHosting } from "./sections";

function SiteHeader() {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  return (
    <header className="border-b border-border bg-background">
      <Container className="flex h-14 items-center justify-between gap-4">
        <BrandLink />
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
          <Button asChild variant="ghost" size="sm">
            <Link href="/showcase">{t("nav.showcase")}</Link>
          </Button>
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
          <h1
            id="hero-title"
            style={{ animationDelay: "80ms" }}
            className="reveal-rise text-[32px] leading-[1.15] font-semibold tracking-tight md:text-[48px]"
          >
            {t("hero.title")}
          </h1>
          <p style={{ animationDelay: "160ms" }} className="reveal-rise text-lg text-muted-foreground md:text-xl">
            {t("hero.description")}
          </p>
          <div style={{ animationDelay: "240ms" }} className="reveal-rise flex flex-wrap items-center gap-3">
            <Button asChild>
              <Link href="/login">{ta("signIn")}</Link>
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
          <p className="text-xs text-muted-foreground">{t("hero.inviteNote")}</p>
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
          <Image src="/logo.svg" alt="" aria-hidden="true" width={16} height={16} className="size-4" />
          {t("footer.note", { appName: t("appName") })}
        </span>
        <span className="flex items-center gap-4">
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

/** Public marketing page for logged-out visitors at `/`. Invitation only: sign in is the only call to action, never signup. */
export function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <Hero />
        <Reveal>
          <Glance />
        </Reveal>
        <Reveal>
          <Features />
        </Reveal>
        <Reveal>
          <Keyboard />
        </Reveal>
        <Reveal>
          <Plan />
        </Reveal>
        <Reveal>
          <Platform />
        </Reveal>
        <Reveal>
          <SelfHosting />
        </Reveal>
        <Reveal>
          <Access />
        </Reveal>
        <Reveal>
          <RequestAccess />
        </Reveal>
      </main>
      <SiteFooter />
    </div>
  );
}
