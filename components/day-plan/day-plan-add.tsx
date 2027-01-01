"use client";

import { EyeOff, Search, Type } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { flushSync } from "react-dom";
import { planSuggestionsAction, searchDayPlanSourcesAction } from "@/app/actions/day-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import { Spinner } from "@/components/ui/spinner";
import type { SourceSearchHit } from "@/lib/day-plan/search";
import type { PlanSuggestions } from "@/lib/day-plan/suggestions";

const GROUPS = ["overdue", "inProgress", "sprint", "todos"] as const;

/**
 * The "add to day plan" box: suggestions for the day (in progress, active
 * sprint, overdue, to-dos) and one input at a time, switched by a button:
 * free-text search over what the viewer can open, or a plain-text item.
 * Every add optionally starts hidden from others.
 */
export function DayPlanAdd({
  workspaceId,
  workspaceSlug,
  day,
  onAdd,
  onAddText,
  busy,
}: {
  workspaceId: string;
  workspaceSlug: string;
  day: string;
  onAdd: (sourceType: string, sourceId: string, hidden: boolean) => void;
  onAddText: (text: string, hidden: boolean) => void;
  busy: boolean;
}) {
  const t = useTranslations("dayPlan");
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SourceSearchHit[]>([]);
  const [searching, setSearching] = React.useState(false);
  const [suggestions, setSuggestions] = React.useState<PlanSuggestions | null>(null);
  const [added, setAdded] = React.useState<ReadonlySet<string>>(new Set());
  const [text, setText] = React.useState("");
  const [mode, setMode] = React.useState<"search" | "text">("search");
  const inputRef = React.useRef<HTMLInputElement>(null);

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

  // The typed query is kept while writing text, but its results only show in search mode.
  const searchingText = mode === "search" && query.trim().length > 0;

  React.useEffect(() => {
    if (searchingText) return;
    let stale = false;
    setAdded(new Set());
    planSuggestionsAction({ workspaceId, day })
      .then((result) => {
        if (!stale && result.ok) setSuggestions(result.data);
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [searchingText, workspaceId, day]);

  const addHit = (hit: SourceSearchHit, hidden: boolean) => {
    onAdd(hit.sourceType, hit.id, hidden);
    setAdded((current) => new Set(current).add(`${hit.sourceType}:${hit.id}`));
  };

  const submitText = (hidden: boolean) => {
    const value = text.trim();
    if (!value) return;
    onAddText(value, hidden);
    setText("");
  };

  const visibleGroups = GROUPS.map((group) => ({
    group,
    hits: (suggestions?.[group] ?? []).filter((hit) => !added.has(`${hit.sourceType}:${hit.id}`)),
  })).filter((entry) => entry.hits.length > 0);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="shrink-0"
          aria-label={t(mode === "search" ? "switchToText" : "switchToSearch")}
          title={t(mode === "search" ? "switchToText" : "switchToSearch")}
          onClick={() => {
            // Render the other input now, so focus can move to it.
            flushSync(() => setMode(mode === "search" ? "text" : "search"));
            inputRef.current?.focus();
          }}
        >
          {mode === "search" ? <Type aria-hidden="true" className="size-4" /> : <Search aria-hidden="true" className="size-4" />}
          {t(mode === "search" ? "modeText" : "modeSearch")}
        </Button>
        {mode === "search" ? (
          <div className="relative min-w-0 flex-1">
            <label htmlFor="day-plan-add" className="sr-only">
              {t("addLabel")}
            </label>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={inputRef}
              id="day-plan-add"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("addPlaceholder")}
              className="pl-8"
            />
          </div>
        ) : (
          <form
            className="flex min-w-0 flex-1 items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              submitText(false);
            }}
          >
            <label htmlFor="day-plan-add-text" className="sr-only">
              {t("addTextPlaceholder")}
            </label>
            <Input
              ref={inputRef}
              id="day-plan-add-text"
              value={text}
              maxLength={200}
              onChange={(event) => setText(event.target.value)}
              placeholder={t("addTextPlaceholder")}
              className="min-w-0 flex-1"
            />
            <Button type="submit" size="sm" variant="secondary" disabled={busy || !text.trim()}>
              {t("add")}
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={t("addTextHidden")}
              disabled={busy || !text.trim()}
              onClick={() => submitText(true)}
            >
              <EyeOff className="size-4" />
            </Button>
          </form>
        )}
      </div>
      {searchingText ? (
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
      ) : visibleGroups.length > 0 ? (
        <section className="flex flex-col gap-2" aria-label={t("suggestions.title")}>
          {visibleGroups.map(({ group, hits: groupHits }) => (
            <div key={group} className="flex flex-col gap-1">
              <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t(`suggestions.${group}`)}</p>
              <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
                {groupHits.map((hit) => (
                  <li key={`${hit.sourceType}:${hit.id}`} className="flex items-center gap-2 px-2 py-1.5">
                    <Lozenge tone="neutral">{t(`source.${hit.sourceType}`)}</Lozenge>
                    <span className="min-w-0 flex-1 truncate text-sm">{hit.target}</span>
                    <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={() => addHit(hit, false)}>
                      {t("add")}
                    </Button>
                    <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => addHit(hit, true)}>
                      {t("addHidden")}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}
      {searching && mode === "search" ? (
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          <Spinner className="size-3" /> {t("searching")}
        </span>
      ) : null}
    </div>
  );
}
