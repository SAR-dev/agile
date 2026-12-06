"use client";

import { AlertCircle, CheckCircle2, RefreshCw } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type IndexStatus = "ready" | "indexing" | "error";

const STATUS_COPY: Record<IndexStatus, { title: string; description: string; wrap: string }> = {
  ready: {
    title: "Search index is up to date",
    description: "New issues and pages appear in search within a minute.",
    wrap: "bg-primary-subtle text-primary-strong",
  },
  indexing: {
    title: "Indexing workspace…",
    description: "Rebuilding embeddings for changed issues and pages.",
    wrap: "bg-muted text-muted-foreground",
  },
  error: {
    title: "Indexing needs attention",
    description: "The last run failed. Reindex to try again.",
    wrap: "bg-destructive/10 text-destructive",
  },
};

/** Search-index health card. Reindex is simulated with a short timer; there is no backend call. */
export function IndexingStatus({
  initialStatus = "ready",
  documents = 1248,
  chunks = 18402,
  lastIndexed = "4 minutes ago",
  onReindex,
}: {
  initialStatus?: IndexStatus;
  documents?: number;
  chunks?: number;
  lastIndexed?: string;
  onReindex?: () => void;
}) {
  const [status, setStatus] = React.useState<IndexStatus>(initialStatus);
  const timer = React.useRef<number | null>(null);

  React.useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const reindex = () => {
    if (status === "indexing") return;
    setStatus("indexing");
    onReindex?.();
    timer.current = window.setTimeout(() => {
      setStatus("ready");
      toast.success("Search index is up to date");
      timer.current = null;
    }, 1500);
  };

  const copy = STATUS_COPY[status];
  const Icon = status === "error" ? AlertCircle : CheckCircle2;

  return (
    <div data-slot="indexing-status" className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-4">
        <span className="flex min-w-0 items-start gap-3">
          <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", copy.wrap)}>
            {status === "indexing" ? <Spinner className="size-4" /> : <Icon className="size-4" />}
          </span>
          <span className="flex flex-col gap-0.5">
            <span className="font-semibold">{copy.title}</span>
            <span className="text-xs text-muted-foreground">{copy.description}</span>
            <span className="text-xs text-muted-foreground">
              {documents.toLocaleString()} documents · {chunks.toLocaleString()} chunks ·{" "}
              {status === "indexing" ? "Updating now" : `Last updated ${lastIndexed}`}
            </span>
          </span>
        </span>
        <Button type="button" variant="secondary" size="sm" disabled={status === "indexing"} onClick={reindex}>
          <RefreshCw className="size-4" />
          {status === "indexing" ? "Indexing…" : "Reindex"}
        </Button>
      </div>
      {status === "indexing" ? <Progress className="mt-3" value={62} aria-label="Indexing progress" /> : null}
    </div>
  );
}
