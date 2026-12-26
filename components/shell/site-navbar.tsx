"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { BrandLogo } from "@/components/system/branding";
import { LanguageSwitcher } from "@/components/system/language-switcher";
import { ThemeSwitcher } from "@/components/system/theme-switcher";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Brand block (icon + site name); always navigates to the root page. */
export function BrandLink({ className }: { className?: string }) {
  const t = useTranslations("landing");
  return (
    <Link
      href="/"
      aria-label={t("appName")}
      className={cn("flex min-w-0 items-center gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/40", className)}
    >
      <BrandLogo priority />
      <span className="truncate text-base font-semibold">{t("appName")}</span>
    </Link>
  );
}

/**
 * Public top navigation for every page outside the workspace shell (auth,
 * showcase, invite, system pages, workspace picker): brand home link on the
 * left, Showcase plus a context-aware auth link on the right. Signed-in
 * visitors get "Your workspaces" instead of "Sign in". `brandOnly` renders the
 * same bar with just the brand, for loading screens: the page that follows
 * brings the links, and the bar does not change height.
 */
export function SiteNavbar({
  signedIn = false,
  languageSwitcher = false,
  themeSwitcher = false,
  brandOnly = false,
}: {
  signedIn?: boolean;
  languageSwitcher?: boolean;
  themeSwitcher?: boolean;
  brandOnly?: boolean;
}) {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  const tn = useTranslations("nav");
  return (
    <header className="shrink-0 border-b border-border bg-background">
      <div className="mx-auto flex h-14 w-full max-w-[1120px] items-center justify-between gap-2 px-5 sm:gap-4">
        <BrandLink />
        {brandOnly ? null : (
          <nav aria-label={t("nav.label")} className="flex items-center gap-1">
            {languageSwitcher ? <LanguageSwitcher /> : null}
            {/* Hidden below sm like the Showcase link: brand + language + theme + CTA overflow ~360px. */}
            {themeSwitcher ? (
              <span className="hidden sm:block">
                <ThemeSwitcher signedIn={signedIn} />
              </span>
            ) : null}
            {/* Hidden below sm: the CTA ("Your workspaces" in ja is long) must
                never be pushed off-screen by secondary links on ~390px. */}
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/showcase">{t("nav.showcase")}</Link>
            </Button>
            {signedIn ? <SignOutButton /> : null}
            <Button asChild size="sm">
              {signedIn ? <Link href="/w">{tn("yourWorkspaces")}</Link> : <Link href="/login">{ta("signIn")}</Link>}
            </Button>
          </nav>
        )}
      </div>
    </header>
  );
}
