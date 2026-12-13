import { House, ShieldX } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import { StatusShell } from "./status-shell";

type NoAccessPageProps = {
  title?: string;
  description?: string;
  homeHref?: string;
  /** Optional request-access action, rendered only when wired. */
  onRequestAccess?: () => void;
  /** A request is already pending. */
  requestPending?: boolean;
  className?: string;
};

/** 403 page for signed-in users without permission; optional request-access action and pending state. */
function NoAccessPage({ title, description, homeHref = "/", onRequestAccess, requestPending, className }: NoAccessPageProps) {
  const t = useTranslations("system");
  const tw = useTranslations("sharedUi.noAccess");
  return (
    <StatusShell
      slot="no-access-page"
      icon={ShieldX}
      eyebrow={<p className="font-mono text-xs text-muted-foreground">403</p>}
      title={title ?? t("noAccessTitle")}
      description={<p className="text-sm text-muted-foreground">{description ?? t("noAccessDescription")}</p>}
      className={className}
    >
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
    </StatusShell>
  );
}

export { NoAccessPage };
