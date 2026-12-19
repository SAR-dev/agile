"use client";

import { FileText } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { LinkablePage } from "@/lib/wiki/page-links";
import type { SearchPages } from "./use-page-search";

/** Search-and-pick dialog for inserting a page link into the page. */
export function PagePicker({
  open,
  onOpenChange,
  search,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  search: SearchPages;
  onPick: (page: LinkablePage) => void;
}) {
  const te = useTranslations("editor");
  const tc = useTranslations("common");
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<LinkablePage[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryNonce is an intentional re-run trigger for the Retry button
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setSearchError(null);
    const timer = window.setTimeout(
      () => {
        void search(query)
          .then((pages) => {
            if (!cancelled) setResults(pages);
          })
          .catch(() => {
            if (!cancelled) {
              setResults([]);
              setSearchError(te("pageLinkSearchFailed"));
            }
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      },
      query ? 200 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query, search, retryNonce, te]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{te("pageLinkPickerTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{te("pageLinkPickerDescription")}</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          aria-label={te("pageLinkSearchPlaceholder")}
          placeholder={te("pageLinkSearchPlaceholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="flex max-h-72 flex-col gap-1 overflow-y-auto" aria-busy={loading || undefined}>
          {loading ? (
            <span className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
              <Spinner /> {tc("loading")}
            </span>
          ) : null}
          {searchError ? (
            <div className="flex items-center justify-between gap-2 py-2">
              <span role="alert" className="text-sm text-destructive">
                {searchError}
              </span>
              <button
                type="button"
                className="text-sm text-primary underline-offset-4 hover:underline"
                onClick={() => setRetryNonce((n) => n + 1)}
              >
                {tc("retry")}
              </button>
            </div>
          ) : null}
          {results.map((page) => (
            <button
              key={page.id}
              type="button"
              onClick={() => onPick(page)}
              className="flex h-9 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
            >
              <FileText className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{page.title}</span>
              <span className="text-xs text-muted-foreground">{page.spaceKey}</span>
            </button>
          ))}
          {!loading && !searchError && results.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{te("pageLinkNoResults")}</p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
