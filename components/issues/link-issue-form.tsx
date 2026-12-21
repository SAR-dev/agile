"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LinkableIssue } from "@/lib/issues/types";
import { IssueSearch } from "./issue-search/issue-search";
import { type IssueRelation, RELATION_KEYS } from "./linked-issues";

export type { LinkableIssue };

const RELATIONS: IssueRelation[] = ["blocks", "is blocked by", "relates to", "duplicates", "is duplicated by"];

type LinkIssueFormProps = {
  /** The workspace the search runs in; unused when `issues` is filtered locally. */
  workspaceId?: string;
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
  /** The in-page layout: label above the field and small buttons. */
  compact?: boolean;
};

/**
 * The link-issue body (search, relation, results, actions) without a dialog
 * around it, so the same form works inline in the issue page and in the dialog.
 */
export function LinkIssueForm({
  workspaceId,
  issues = [],
  searchIssues,
  exclude,
  enabled = true,
  onLink,
  onDone,
  onCancel,
  compact,
}: LinkIssueFormProps) {
  const t = useTranslations("issues");
  const te = useTranslations("enums");
  const relationId = React.useId();
  const [relation, setRelation] = React.useState<IssueRelation>("relates to");
  // The chosen issue itself, not just its id: a new search must not silently drop the choice.
  const [selected, setSelected] = React.useState<LinkableIssue | null>(null);
  const [linking, setLinking] = React.useState(false);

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
      <div className={compact ? "grid gap-1.5" : "grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2"}>
        {compact ? (
          <Label htmlFor={relationId}>{t("relation")}</Label>
        ) : (
          <label htmlFor={relationId} className="text-xs text-muted-foreground">
            {t("relation")}
          </label>
        )}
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
      <IssueSearch
        workspaceId={workspaceId}
        search={searchIssues}
        items={issues}
        enabled={enabled}
        exclude={exclude}
        selectedId={selected?.id ?? null}
        pin={selected}
        inputLabel={t("searchIssues")}
        onPick={setSelected}
        disabled={linking}
        collapseResults
      />
      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button
            type="button"
            variant={compact ? "ghost" : "secondary"}
            size={compact ? "sm" : "default"}
            disabled={linking}
            onClick={onCancel}
          >
            {t("cancel")}
          </Button>
        ) : null}
        <Button
          type="button"
          size={compact ? "sm" : "default"}
          disabled={!selected || linking}
          aria-busy={linking || undefined}
          onClick={() => void link()}
        >
          {linking ? t("linking") : t("linkIssue")}
        </Button>
      </div>
    </div>
  );
}
