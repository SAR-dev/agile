"use client";

import { Eye, EyeOff, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { flushSync } from "react-dom";
import { searchDayPlanSourcesAction } from "@/app/actions/day-plan";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { SourceSearchHit } from "@/lib/day-plan/search";

type Mode = "search" | "text";

/**
 * The "add to day plan" card: a Search work / Write text switch over one input.
 * Search results open inside the card and a row adds itself; the visibility
 * button decides whether the next items start hidden from others.
 */
export function DayPlanAdd({
  workspaceId,
  workspaceSlug,
  onAdd,
  onAddText,
  busy,
}: {
  workspaceId: string;
  workspaceSlug: string;
  onAdd: (sourceType: string, sourceId: string, hidden: boolean) => void;
  onAddText: (text: string, hidden: boolean) => void;
  busy: boolean;
}) {
  const t = useTranslations("dayPlan");
  const [mode, setMode] = React.useState<Mode>("search");
  const [hidden, setHidden] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [text, setText] = React.useState("");
  // `query` is the search the hits belong to, which lags behind the input.
  const [found, setFound] = React.useState<{ query: string; hits: SourceSearchHit[] }>({ query: "", hits: [] });
  const inputRef = React.useRef<HTMLInputElement>(null);
  const q = query.trim();

  React.useEffect(() => {
    if (!q) {
      setFound({ query: "", hits: [] });
      return;
    }
    let stale = false;
    const timer = window.setTimeout(() => {
      searchDayPlanSourcesAction({ workspaceId, workspaceSlug, query: q })
        .then((result) => {
          if (!stale) setFound({ query: q, hits: result.ok ? result.data : [] });
        })
        .catch(() => {
          if (!stale) setFound({ query: q, hits: [] });
        });
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [q, workspaceId, workspaceSlug]);

  const isText = mode === "text";
  const searching = q !== "" && found.query !== q;

  const addHit = (hit: SourceSearchHit) => {
    if (busy) return;
    onAdd(hit.sourceType, hit.id, hidden);
    setQuery("");
    inputRef.current?.focus();
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isText) {
      const value = text.trim();
      if (!value || busy) return;
      onAddText(value, hidden);
      setText("");
      return;
    }
    // Enter takes the first match, but never one left over from an earlier query.
    const first = found.hits[0];
    if (q && !searching && first) addHit(first);
  };

  const switchTo = (next: string) => {
    // Pressing the current one again reports "": keep it selected.
    if (next !== "search" && next !== "text") return;
    // Render the other input now, so focus can move to it.
    flushSync(() => setMode(next));
    inputRef.current?.focus();
  };

  const inputLabel = t(isText ? "addTextPlaceholder" : "addLabel");

  return (
    <div className="flex flex-col rounded-xl border border-border-strong bg-card">
      <ToggleGroup type="single" value={mode} onValueChange={switchTo} aria-label={t("addModeAria")} className="self-start px-2 pt-2">
        <ToggleGroupItem value="search">{t("modeSearch")}</ToggleGroupItem>
        <ToggleGroupItem value="text">{t("modeText")}</ToggleGroupItem>
      </ToggleGroup>
      <form className="flex items-center gap-2 p-2" onSubmit={submit}>
        <Input
          ref={inputRef}
          aria-label={inputLabel}
          value={isText ? text : query}
          maxLength={isText ? 200 : undefined}
          onChange={(event) => (isText ? setText(event.target.value) : setQuery(event.target.value))}
          // Enter that confirms an IME conversion (Japanese input) must not add anything.
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
          }}
          placeholder={t(isText ? "addTextPlaceholder" : "addPlaceholder")}
          className="min-w-0 flex-1"
        />
        <Button type="button" variant="secondary" size="sm" title={t("visibilityHint")} onClick={() => setHidden((value) => !value)}>
          {hidden ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
          {t(hidden ? "hidden" : "visibleState")}
        </Button>
        {isText ? (
          <Button type="submit" size="sm" disabled={busy || !text.trim()}>
            {t("add")}
          </Button>
        ) : null}
      </form>
      {!isText && q ? (
        <div className="border-t border-border p-1">
          <ul aria-label={t("resultsAria")} className="flex flex-col">
            {found.hits.map((hit) => (
              <li key={`${hit.sourceType}:${hit.id}`}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => addHit(hit)}
                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-50"
                >
                  <Lozenge tone="neutral">{t(`source.${hit.sourceType}`)}</Lozenge>
                  <span className="min-w-0 flex-1 truncate text-sm">{hit.target}</span>
                  <span className="flex items-center gap-1 text-sm font-medium text-primary-strong">
                    <Plus aria-hidden="true" className="size-4" />
                    {t("add")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {searching ? (
            <p className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground">
              <Spinner className="size-3" /> {t("searching")}
            </p>
          ) : found.hits.length === 0 ? (
            <p className="px-2 py-1.5 text-sm text-muted-foreground">{t("noMatchesHint")}</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
