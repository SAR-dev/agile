import { House, ShieldX } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

type NoAccessPageProps = {
  title?: string;
  description?: string;
  homeHref?: string;
  /** Wave 0 extension (E10): request-access action, rendered only when wired. */
  onRequestAccess?: () => void;
  /** Wave 0 extension (E10): a request is already pending. */
  requestPending?: boolean;
  className?: string;
};

/** 403 page for signed-in users without permission. Wave 0: optional request-access action and pending state. */
function NoAccessPage({ title, description, homeHref = "/", onRequestAccess, requestPending, className }: NoAccessPageProps) {
  const t = useTranslations("system");
  const tw = useTranslations("wave0.noAccess");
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
      <div className="flex flex-wrap items-center justify-center gap-2">
        {onRequestAccess && !requestPending ? <Button onClick={onRequestAccess}>{tw("requestAccess")}</Button> : null}
        {requestPending ? (
          <>
            <Lozenge tone="progress">{tw("requestPending")}</Lozenge>
            <p className="w-full text-xs text-muted-foreground">{tw("requested")}</p>
          </>
        ) : null}
        <Button variant="secondary" asChild>
          <Link href={homeHref}>
            <House className="size-4" aria-hidden="true" />
            {t("backToWorkspace")}
          </Link>
        </Button>
      </div>
    </div>
  );
}

export { NoAccessPage };
