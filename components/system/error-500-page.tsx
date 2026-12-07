"use client";

import { House, RotateCcw, ServerCrash } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Error500PageProps = {
  referenceId?: string;
  title?: string;
  description?: string;
  homeHref?: string;
  onRetry?: () => void;
  className?: string;
};

/** Generic server error page. Retry is demo-only until onRetry is supplied. */
function Error500Page({
  referenceId = "err_7f3c9a21",
  title = "Something went wrong",
  description = "We couldn't load this page. Try again, or head back to the workspace.",
  homeHref = "/",
  onRetry,
  className,
}: Error500PageProps) {
  const [retried, setRetried] = React.useState(false);

  return (
    <div
      data-slot="error-500-page"
      className={cn(
        "flex min-h-80 flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border-strong bg-card px-6 py-10 text-center",
        className,
      )}
    >
      <div className="flex size-8 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <ServerCrash className="size-4" aria-hidden="true" />
      </div>
      <div className="flex flex-col gap-1">
        <p className="font-mono text-xs text-muted-foreground">500</p>
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
        <p className="text-xs text-muted-foreground">
          Reference: <span className="font-mono text-foreground">{referenceId}</span>
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button
          onClick={() => {
            setRetried(true);
            onRetry?.();
          }}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          Retry
        </Button>
        <Button variant="secondary" asChild>
          <Link href={homeHref}>
            <House className="size-4" aria-hidden="true" />
            Home
          </Link>
        </Button>
      </div>
      <p role="status" className="min-h-4 text-xs text-muted-foreground">
        {retried ? "Retrying…" : ""}
      </p>
    </div>
  );
}

export { Error500Page };
