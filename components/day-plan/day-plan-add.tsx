"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { searchDayPlanSourcesAction } from "@/app/actions/day-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import { Spinner } from "@/components/ui/spinner";
import type { SourceSearchHit } from "@/lib/day-plan/search";

/**
 * The "add to day plan" box: searches tickets, pages and comments the viewer can
 * open, and adds a hit to the day (optionally already hidden from others).
 */
export function DayPlanAdd({
  workspaceId,
  workspaceSlug,
  onAdd,
  busy,
}: {
  workspaceId: string;
  workspaceSlug: string;
  onAdd: (sourceType: string, sourceId: string, hidden: boolean) => void;
  busy: boolean;
}) {
  const t = useTranslations("dayPlan");
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SourceSearchHit[]>([]);
  const [searching, setSearching] = React.useState(false);

  React.useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits([]);
      return;
    }
    let stale = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      searchDayPlanSourcesAction({ workspaceId, workspaceSlug, query: q })
        .then((result) => {
          if (!stale && result.ok) setHits(result.data);
        })
        .finally(() => {
          if (!stale) setSearching(false);
        });
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [query, workspaceId, workspaceSlug]);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative">
        <label htmlFor="day-plan-add" className="sr-only">
          {t("addLabel")}
        </label>
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          id="day-plan-add"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("addPlaceholder")}
          className="pl-8"
        />
      </div>
      {query.trim() ? (
        <ul aria-label={t("resultsAria")} className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
          {hits.map((hit) => (
            <li key={`${hit.sourceType}:${hit.id}`} className="flex items-center gap-2 px-2 py-1.5">
              <Lozenge tone="neutral">{t(`source.${hit.sourceType}`)}</Lozenge>
              <span className="min-w-0 flex-1 truncate text-sm">{hit.target}</span>
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => onAdd(hit.sourceType, hit.id, false)}>
                {t("add")}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => onAdd(hit.sourceType, hit.id, true)}>
                {t("addHidden")}
              </Button>
            </li>
          ))}
          {hits.length === 0 && !searching ? <li className="px-2 py-1.5 text-sm text-muted-foreground">{t("noMatches")}</li> : null}
        </ul>
      ) : null}
      {searching ? (
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3" /> {t("searching")}
        </span>
      ) : null}
    </div>
  );
}
