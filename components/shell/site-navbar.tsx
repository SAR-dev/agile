"use client";

import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { LanguageSwitcher } from "@/components/system/language-switcher";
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
      <Image src="/logo.svg" alt="" aria-hidden="true" width={24} height={24} className="size-6" priority />
      <span className="truncate text-base font-semibold">{t("appName")}</span>
    </Link>
  );
}

/**
 * Public top navigation for every page outside the workspace shell (auth,
 * showcase, invite, system pages, workspace picker): brand home link on the
 * left, Showcase plus a context-aware auth link on the right. Signed-in
 * visitors get "Your workspaces" instead of "Sign in".
 */
export function SiteNavbar({ signedIn = false, languageSwitcher = false }: { signedIn?: boolean; languageSwitcher?: boolean }) {
  const t = useTranslations("landing");
  const ta = useTranslations("auth");
  const tn = useTranslations("nav");
  return (
    <header className="shrink-0 border-b border-border bg-background">
      <div className="mx-auto flex h-14 w-full max-w-[1120px] items-center justify-between gap-4 px-5">
        <BrandLink />
        <nav aria-label={t("nav.label")} className="flex items-center gap-1">
          {languageSwitcher ? <LanguageSwitcher /> : null}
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
      </div>
    </header>
  );
}
