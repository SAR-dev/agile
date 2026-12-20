"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatIssueKey } from "@/lib/utils";
import { type IssueRelation, RELATION_KEYS } from "./linked-issues";

export type LinkableIssue = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  status: string;
  statusName: string;
  category: StatusCategory;
  type: string;
  typeName: string;
  typeColor: string;
};

const RELATIONS: IssueRelation[] = ["blocks", "is blocked by", "relates to", "duplicates", "is duplicated by"];

type LinkIssueFormProps = {
  issues?: LinkableIssue[];
  /** When provided, results come from this search (debounced) instead of filtering `issues`. */
  searchIssues?: (query: string) => Promise<LinkableIssue[]>;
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
export function LinkIssueForm({ issues = [], searchIssues, onLink, onDone, onCancel }: LinkIssueFormProps) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const tc = useTranslations("common");
  const relationId = React.useId();
  const [query, setQuery] = React.useState("");
  const [relation, setRelation] = React.useState<IssueRelation>("relates to");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [remote, setRemote] = React.useState<LinkableIssue[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [searchError, setSearchError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const [linking, setLinking] = React.useState(false);
  const requestRef = React.useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryNonce is an intentional re-run trigger for the Retry button
  React.useEffect(() => {
    if (!searchIssues) return;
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
    return () => clearTimeout(handle);
  }, [searchIssues, query, retryNonce, t]);

  const term = query.trim().toLowerCase();
  const results = searchIssues
    ? (remote ?? [])
    : issues.filter(
        (issue) =>
          !term || issue.title.toLowerCase().includes(term) || formatIssueKey(issue.projectKey, issue.number).toLowerCase().includes(term),
      );
  const selected = results.find((issue) => issue.id === selectedId);

  const link = async () => {
    if (!selected || linking) return;
    setLinking(true);
    try {
      const result = await onLink?.(selected, relation);
      if (result === false) return;
      onDone?.();
      setSelectedId(null);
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
          aria-label={t("searchIssues")}
          placeholder={t("searchByKeyOrTitle")}
          value={query}
          disabled={linking}
          onChange={(event) => setQuery(event.target.value)}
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
      <div
        data-slot="link-issue-results"
        role="listbox"
        aria-label={t("issuesAria")}
        className="max-h-56 overflow-y-auto rounded-lg border border-border"
      >
        {searching ? <p className="p-3 text-sm text-muted-foreground">{t("searching")}</p> : null}
        {!searching && searchError ? (
          <div className="flex items-center justify-between gap-2 p-3">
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
        {!searching && !searchError && results.length === 0 ? (
          <p className="p-3 text-sm text-muted-foreground">{term ? t("noIssuesMatch", { query }) : t("noIssuesFound")}</p>
        ) : null}
        {results.map((issue) => (
          <button
            key={issue.id}
            type="button"
            role="option"
            disabled={linking}
            aria-selected={issue.id === selectedId}
            onClick={() => setSelectedId(issue.id)}
            className="flex h-8 w-full items-center gap-2 border-b border-border px-2 text-left text-sm outline-none last:border-b-0 hover:bg-accent data-[selected=true]:bg-primary-subtle"
            data-selected={issue.id === selectedId}
          >
            <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
            <IssueKey projectKey={issue.projectKey} number={issue.number} />
            <span className="min-w-0 flex-1 truncate">{issue.title}</span>
            <StatusLozenge category={issue.category} label={issue.statusName} />
          </button>
        ))}
      </div>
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
