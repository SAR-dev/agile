"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { searchLinkableIssuesAction } from "@/app/actions/issues";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { IssueKey, TypeDot } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import type { LinkableIssue } from "@/lib/issues/types";
import type { IssueChipData } from "./issue-node";

/** Search-and-pick dialog for inserting an issue chip into the page. */
export function IssuePicker({
  open,
  onOpenChange,
  workspaceId,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  onPick: (chip: IssueChipData) => void;
}) {
  const te = useTranslations("editor");
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<LinkableIssue[]>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(
      () => {
        void searchLinkableIssuesAction({ workspaceId, query })
          .then((result) => {
            if (cancelled) return;
            setResults(result.ok ? result.data : []);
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
  }, [open, query, workspaceId]);

  const pick = (issue: LinkableIssue) => {
    onPick({ projectKey: issue.projectKey, number: issue.number, title: issue.title, status: issue.status });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{te("issuePickerTitle")}</DialogTitle>
          <DialogDescription className="sr-only">{te("issuePickerDescription")}</DialogDescription>
        </DialogHeader>
        <Input
          autoFocus
          aria-label={te("issueSearchPlaceholder")}
          placeholder={te("issueSearchPlaceholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {results.map((issue) => (
            <button
              key={issue.id}
              type="button"
              onClick={() => pick(issue)}
              className="flex h-9 items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
            >
              <TypeDot type={issue.type} color={issue.typeColor} label={issue.typeName} />
              <IssueKey projectKey={issue.projectKey} number={issue.number} />
              <span className="min-w-0 flex-1 truncate">{issue.title}</span>
              <StatusLozenge category={issue.category} label={issue.statusName} />
            </button>
          ))}
          {!loading && results.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">{te("issueNoResults")}</p>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
