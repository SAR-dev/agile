import Link from "next/link";
import { useTranslations } from "next-intl";
import { BrandLogo } from "@/components/system/branding";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { AiDemo } from "./ai-demo";
import { BoardPreview } from "./hero-board";
import { RICH } from "./highlight";
import { Brand, Migrate, Security } from "./highlights";
import { PauseButton } from "./motion";
import { Container, Features, Glance, Plan, SelfHosting, SourceCode } from "./sections";
import { SiteHeader } from "./site-header";
import { Story } from "./story";

function Hero() {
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
            <Button asChild>
              <Link href="#source">{t("hero.primaryCta")}</Link>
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

/** Public marketing page for logged-out visitors at `/`. It addresses buyers of the source code; there is no public signup. */
export function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main>
        <Hero />
        <Glance />
        <Features />
        <AiDemo />
        <Story />
        <Plan />
        <SourceCode />
        <Brand />
        <Migrate />
        <Security />
        <SelfHosting />
      </main>
      <SiteFooter />
      <PauseButton />
    </div>
  );
}
