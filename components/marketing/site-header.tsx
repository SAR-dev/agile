import Link from "next/link";
import { useTranslations } from "next-intl";
import { BrandLink } from "@/components/shell/site-navbar";
import { LanguageSwitcher } from "@/components/system/language-switcher";
import { ThemeSwitcher } from "@/components/system/theme-switcher";
import { Button } from "@/components/ui/button";
import { DEMO_HREF } from "./demo-prompt";
import { Container } from "./sections";

/** Public header shared by the marketing page and the Markdown documentation site. */
export function SiteHeader({ demo = false }: { demo?: boolean }) {
  const t = useTranslations("landing");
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
          {/* In demo mode both "sign in" and "try the demo" lead to /login, so one button does both. */}
          <Button asChild size="sm">
            <Link href={demo ? DEMO_HREF : "/login"}>{demo ? t("demo.headerCta") : ta("signIn")}</Link>
          </Button>
        </div>
      </Container>
    </header>
  );
}
