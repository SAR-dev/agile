import Link from "next/link";
import { useTranslations } from "next-intl";
import { BrandLink } from "@/components/shell/site-navbar";
import { LanguageSwitcher } from "@/components/system/language-switcher";
import { ThemeSwitcher } from "@/components/system/theme-switcher";
import { Button } from "@/components/ui/button";
import { Container } from "./sections";

/** Public header shared by the marketing page and the Markdown documentation site. */
export function SiteHeader() {
  const ta = useTranslations("auth");
  const nav = useTranslations("nav");
  return (
    <header className="border-b border-border bg-background">
      <Container className="flex h-14 items-center justify-between gap-4">
        <BrandLink />
        <div className="flex items-center gap-3">
          <Link href="/docs" className="hidden text-sm text-muted-foreground hover:text-foreground hover:underline sm:block">
            {nav("docs")}
          </Link>
          <LanguageSwitcher />
          <div className="hidden sm:block">
            <ThemeSwitcher />
          </div>
          <Button asChild size="sm">
            <Link href="/login">{ta("signIn")}</Link>
          </Button>
        </div>
      </Container>
    </header>
  );
}
