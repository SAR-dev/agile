import Link from "next/link";
import { useTranslations } from "next-intl";
import { BrandLink } from "@/components/shell/site-navbar";
import { LanguageSwitcher } from "@/components/system/language-switcher";
import { ThemeSwitcher } from "@/components/system/theme-switcher";
import { Container } from "./sections";

/** Public header shared by the marketing page and the Markdown documentation site. */
export function SiteHeader() {
  const ta = useTranslations("auth");
  const nav = useTranslations("nav");
  const t = useTranslations("landing.nav");
  return (
    <header className="border-b border-border bg-background">
      <Container className="flex h-14 items-center justify-between gap-4">
        <BrandLink />
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <Link href="/#features" className="hidden text-sm text-primary underline underline-offset-4 hover:text-primary-strong sm:block">
            {t("features")}
          </Link>
          <Link href="/docs" className="hidden text-sm text-primary underline underline-offset-4 hover:text-primary-strong sm:block">
            {nav("docs")}
          </Link>
          <Link href="/login" className="whitespace-nowrap text-sm text-primary underline underline-offset-4 hover:text-primary-strong">
            {ta("signIn")}
          </Link>
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>
      </Container>
    </header>
  );
}
