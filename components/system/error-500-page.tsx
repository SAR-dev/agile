"use client";

import { House, RotateCcw, ServerCrash } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { StatusShell } from "./status-shell";

type Error500PageProps = {
  referenceId?: string;
  title?: string;
  description?: string;
  homeHref?: string;
  onRetry?: () => void;
  className?: string;
};

/** Generic server error page. Retry is demo-only until onRetry is supplied. */
function Error500Page({ referenceId = "err_7f3c9a21", title, description, homeHref = "/", onRetry, className }: Error500PageProps) {
  const t = useTranslations("system");
  const [retried, setRetried] = React.useState(false);

  return (
    <StatusShell
      slot="error-500-page"
      icon={ServerCrash}
      eyebrow={<p className="font-mono text-xs text-muted-foreground">500</p>}
      title={title ?? t("errorTitle")}
      description={
        <>
          <p className="text-sm text-muted-foreground">{description ?? t("errorDescription")}</p>
          <p className="text-xs text-muted-foreground">{t("reference", { id: referenceId })}</p>
        </>
      }
      className={className}
    >
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          onClick={() => {
            setRetried(true);
            onRetry?.();
          }}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          {t("retry")}
        </Button>
        <Button variant="secondary" asChild>
          <Link href={homeHref}>
            <House className="size-4" aria-hidden="true" />
            {t("home")}
          </Link>
        </Button>
      </div>
      <p role="status" className="min-h-4 text-xs text-muted-foreground">
        {retried ? t("retrying") : ""}
      </p>
    </StatusShell>
  );
}

export { Error500Page };
