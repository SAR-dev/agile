import { FileQuestion, House } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { StatusShell } from "./status-shell";

type NotFoundPageProps = {
  title?: string;
  description?: string;
  homeHref?: string;
  className?: string;
};

/** 404 page. Static markup so it can be rendered from not-found.tsx. */
function NotFoundPage({ title, description, homeHref = "/", className }: NotFoundPageProps) {
  const t = useTranslations("system");
  return (
    <StatusShell
      slot="not-found-page"
      icon={FileQuestion}
      eyebrow={<p className="font-mono text-xs text-muted-foreground">404</p>}
      title={title ?? t("notFoundTitle")}
      description={<p className="text-sm text-muted-foreground">{description ?? t("notFoundDescription")}</p>}
      className={className}
    >
      <Button asChild>
        <Link href={homeHref}>
          <House className="size-4" aria-hidden="true" />
          {t("home")}
        </Link>
      </Button>
    </StatusShell>
  );
}

export { NotFoundPage };
