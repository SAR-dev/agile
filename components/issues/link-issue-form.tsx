"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LinkableIssue } from "@/lib/issues/types";
import { formatIssueKey } from "@/lib/utils";
import { type IssueRelation, RELATION_KEYS } from "./linked-issues";

export type { LinkableIssue };

const RELATIONS: IssueRelation[] = ["blocks", "is blocked by", "relates to", "duplicates", "is duplicated by"];

type LinkIssueFormProps = {
  issues?: LinkableIssue[];
  /** When provided, results come from this search (debounced) instead of filtering `issues`. */
  searchIssues?: (query: string) => Promise<LinkableIssue[]>;
  /** `false` holds the first search back, for a form that sits folded in the page and may never be opened. */
  enabled?: boolean;
  /** Hides results that cannot be linked here, for example the issue itself. */
  exclude?: (issue: LinkableIssue) => boolean;
  /** Return false to keep the form open after a failed link. */
  onLink?: (issue: LinkableIssue, relation: IssueRelation) => boolean | undefined | Promise<boolean | undefined>;
  /** Called after a successful link, to close the surrounding dialog. */
  onDone?: () => void;
  onCancel?: () => void;
};

/**
 * The link-issue body (search, relation, results, actions) without a dialog
 * around it, so the same form works inline in the issue page and in the dialog.
 */
export function LinkIssueForm({ issues = [], searchIssues, exclude, enabled = true, onLink, onDone, onCancel }: LinkIssueFormProps) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const tc = useTranslations("common");
  const relationId = React.useId();
  const [query, setQuery] = React.useState("");
  const [relation, setRelation] = React.useState<IssueRelation>("relates to");
  // The chosen issue itself, not just its id: a new search must not silently drop the choice.
  const [selected, setSelected] = React.useState<LinkableIssue | null>(null);
  const [remote, setRemote] = React.useState<LinkableIssue[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const [linking, setLinking] = React.useState(false);
  const requestRef = React.useRef(0);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryNonce is an intentional re-run trigger for the Retry button
  React.useEffect(() => {
    if (!searchIssues || !enabled) return;
    const handle = setTimeout(() => {
      const request = ++requestRef.current;
      setSearching(true);
      setSearchError(null);
      searchIssues(query)
        .then((results) => {
          if (requestRef.current === request) setRemote(results);
        })
        .catch((error: unknown) => {
          if (requestRef.current === request) {
            setRemote([]);
            setSearchError(error instanceof Error ? error.message : t("searchFailed"));
          }
        })
        .finally(() => {
          if (requestRef.current === request) setSearching(false);
        });
    }, 250);
    return () => {
      clearTimeout(handle);
      // A response for an older query (or after unmount) must not overwrite newer results.
      requestRef.current++;
    };
  }, [searchIssues, enabled, query, retryNonce, t]);

  const term = query.trim().toLowerCase();
  const found = searchIssues
    ? (remote ?? [])
    : issues.filter(
        (issue) =>
          !term || issue.title.toLowerCase().includes(term) || formatIssueKey(issue.projectKey, issue.number).toLowerCase().includes(term),
      );
  const results = exclude ? found.filter((issue) => !exclude(issue)) : found;
  // Keep the chosen issue visible even when the current search does not return it.
  const rows = selected && !results.some((issue) => issue.id === selected.id) ? [selected, ...results] : results;
  // Before the first response arrives there is nothing to say yet: no "No issues found" flash.
  const settled = !searchIssues || remote !== null;

  // The results are a listbox: arrows move between the search field and the options.
  const moveFocus = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const options = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]:not(:disabled)') ?? []);
    const index = options.indexOf(document.activeElement as HTMLElement);
    if (options.length === 0 || (index === -1 && event.key === "ArrowUp")) return;
    event.preventDefault();
    const next = index + (event.key === "ArrowDown" ? 1 : -1);
    if (next < 0) inputRef.current?.focus();
    else options[Math.min(next, options.length - 1)]?.focus();
  };

  const link = async () => {
    if (!selected || linking) return;
    setLinking(true);
    try {
      const result = await onLink?.(selected, relation);
      if (result === false) return;
      onDone?.();
      setSelected(null);
    } catch {
      // The onLink implementation toasts the failure; the form stays open with the selection intact so the user can retry.
    } finally {
      setLinking(false);
    }
  };

  return (
    <div data-slot="link-issue-form" className="flex flex-col gap-3">
      <div className="relative">
        <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
        <Input
          ref={inputRef}
          aria-label={t("searchIssues")}
          placeholder={t("searchByKeyOrTitle")}
          value={query}
          disabled={linking}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={moveFocus}
          className="pl-8"
        />
      </div>
      <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2">
        <label htmlFor={relationId} className="text-xs text-muted-foreground">
          {t("relation")}
        </label>
        <Select value={relation} disabled={linking} onValueChange={(value) => setRelation(value as IssueRelation)}>
          <SelectTrigger id={relationId} aria-label={t("relation")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {RELATIONS.map((item) => (
              <SelectItem key={item} value={item}>
                {te(RELATION_KEYS[item])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {searching ? <p className="px-1 text-sm text-muted-foreground">{t("searching")}</p> : null}
      {!searching && searchError ? (
        <div className="flex items-center justify-between gap-2 px-1">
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
      {!searching && !searchError && settled && rows.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">{term ? t("noIssuesMatch", { query }) : t("noIssuesFound")}</p>
      ) : null}
      {rows.length > 0 ? (
        <div
          ref={listRef}
          data-slot="link-issue-results"
          role="listbox"
          aria-label={t("issuesAria")}
          aria-busy={searching || undefined}
          onKeyDown={moveFocus}
          className="max-h-56 overflow-y-auto rounded-lg border border-border"
        >
          {rows.map((issue) => (
            <button
              key={issue.id}
              type="button"
              role="option"
              disabled={linking}
              aria-selected={issue.id === selected?.id}
              onClick={() => setSelected(issue)}
              className="flex h-8 w-full items-center gap-2 border-b border-border px-2 text-left text-sm outline-none last:border-b-0 hover:bg-accent focus-visible:bg-accent data-[selected=true]:bg-primary-subtle pointer-coarse:h-11"
              data-selected={issue.id === selected?.id}
            >
              <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
              <IssueKey projectKey={issue.projectKey} number={issue.number} />
              <span className="min-w-0 flex-1 truncate">{issue.title}</span>
              <StatusLozenge category={issue.category} label={issue.statusName} />
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="secondary" disabled={linking} onClick={onCancel}>
            {t("cancel")}
          </Button>
        ) : null}
        <Button type="button" disabled={!selected || linking} aria-busy={linking || undefined} onClick={() => void link()}>
          {linking ? t("linking") : t("linkIssue")}
        </Button>
      </div>
    </div>
  );
}
