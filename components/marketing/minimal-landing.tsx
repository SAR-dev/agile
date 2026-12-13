import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "@/components/system/language-switcher";
import { Button } from "@/components/ui/button";
import { lozengeVariants } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

/**
 * Minimal root page shipped in Docker images (LANDING_MODE=minimal, the
 * Dockerfile default): brand, headline, description, Sign in + Showcase
 * buttons and the invitation note — no marketing sections or previews.
 * The full page (landing-page.tsx) remains the dev/hosted variant.
 */
export async function MinimalLanding() {
  const t = await getTranslations("landing");
  const ta = await getTranslations("auth");
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-14 w-full max-w-[1120px] items-center justify-between gap-4 px-5">
          <Link
            href="/"
            aria-label={t("appName")}
            className="flex items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <Image src="/logo.svg" alt="" aria-hidden="true" width={24} height={24} className="size-6" priority />
            <span className="whitespace-nowrap text-base font-semibold">{t("appName")}</span>
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <Button asChild size="sm">
              <Link href="/login">{ta("signIn")}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section aria-labelledby="hero-title" className="border-b border-border">
          <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-10 px-5 py-12 md:py-20">
            <div className="flex max-w-[720px] flex-col gap-5">
              <span className={cn(lozengeVariants({ tone: "neutral" }), "self-start")}>{t("hero.badge")}</span>
              <h1 id="hero-title" className="text-[32px] leading-[1.15] font-semibold tracking-tight md:text-[48px]">
                {t("hero.title")}
              </h1>
              <p className="text-lg text-muted-foreground md:text-xl">{t("hero.description")}</p>
              <div className="flex flex-wrap items-center gap-3">
                <Button asChild>
                  <Link href="/login">{ta("signIn")}</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link href="/showcase">{t("nav.showcase")}</Link>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">{t("hero.inviteNote")}</p>
            </div>
          </div>
        </section>
      </main>

      <footer>
        <div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center gap-3 px-5 py-6 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <Image src="/logo.svg" alt="" aria-hidden="true" width={16} height={16} className="size-4" />
            {t("footer.note", { appName: t("appName") })}
          </span>
        </div>
      </footer>
    </div>
  );
}
