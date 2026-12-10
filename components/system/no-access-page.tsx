import { House, ShieldX } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type NoAccessPageProps = {
  title?: string;
  description?: string;
  homeHref?: string;
  className?: string;
};

/** 403 page for signed-in users without permission. */
function NoAccessPage({ title, description, homeHref = "/", className }: NoAccessPageProps) {
  const t = useTranslations("system");
  return (
    <div
      data-slot="no-access-page"
      className={cn(
        "flex min-h-80 flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border-strong bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex size-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <ShieldX className="size-4" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-mono text-xs text-muted-foreground">403</p>
        <h1 className="text-2xl font-semibold">{title ?? t("noAccessTitle")}</h1>
        <p className="text-sm text-muted-foreground">{description ?? t("noAccessDescription")}</p>
      </div>
      <Button variant="secondary" asChild>
        <Link href={homeHref}>
          <House className="size-4" aria-hidden="true" />
          {t("backToWorkspace")}
        </Link>
      </Button>
    </div>
  );
}

export { NoAccessPage };
