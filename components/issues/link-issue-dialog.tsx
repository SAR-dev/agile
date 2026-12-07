"use client";

import { Search } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { IssueKey, type IssueType, TypeDot } from "@/components/ui/issue-meta";
import { type StatusKey, StatusLozenge } from "@/components/ui/lozenge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn, formatIssueKey } from "@/lib/utils";
import type { IssueRelation } from "./linked-issues";

export type LinkableIssue = { id: string; projectKey: string; number: number; title: string; status: StatusKey; type: IssueType };

const RELATIONS: IssueRelation[] = ["blocks", "is blocked by", "relates to", "duplicates", "is duplicated by"];

const DEMO_ISSUES: LinkableIssue[] = [
  { id: "l1", projectKey: "ENG", number: 38, title: "Six-box code input with paste support", status: "in_progress", type: "story" },
  { id: "l2", projectKey: "ENG", number: 41, title: "Rate limit the login code endpoint", status: "todo", type: "task" },
  { id: "l3", projectKey: "ENG", number: 44, title: "Recovery codes download is blank", status: "done", type: "bug" },
];

type LinkIssueDialogProps = {
  children?: React.ReactNode;
  issues?: LinkableIssue[];
  /** When provided, results come from this search (debounced) instead of filtering `issues`. */
  searchIssues?: (query: string) => Promise<LinkableIssue[]>;
  /** Return false to keep the dialog open after a failed link. */
  onLink?: (issue: LinkableIssue, relation: IssueRelation) => boolean | undefined | Promise<boolean | undefined>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

/** Search an issue, pick a relation, then link it. */
function LinkIssueDialog({ children, issues = DEMO_ISSUES, searchIssues, onLink, open, onOpenChange, className }: LinkIssueDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [relation, setRelation] = React.useState<IssueRelation>("relates to");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [remote, setRemote] = React.useState<LinkableIssue[] | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [linking, setLinking] = React.useState(false);
  const requestRef = React.useRef(0);
  const isOpen = open ?? internalOpen;
  const changeOpen = (next: boolean) => {
    setInternalOpen(next);
    onOpenChange?.(next);
    if (next) {
      setQuery("");
      setSelectedId(null);
    }
  };
  React.useEffect(() => {
    if (!searchIssues || !isOpen) return;
    const handle = setTimeout(() => {
      const request = ++requestRef.current;
      setSearching(true);
      searchIssues(query)
        .then((results) => {
          if (requestRef.current === request) setRemote(results);
        })
        .catch(() => {
          if (requestRef.current === request) setRemote([]);
        })
        .finally(() => {
          if (requestRef.current === request) setSearching(false);
        });
    }, 250);
    return () => clearTimeout(handle);
  }, [searchIssues, query, isOpen]);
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
    const result = await onLink?.(selected, relation);
    setLinking(false);
    if (result === false) return;
    changeOpen(false);
    setSelectedId(null);
  };

  return (
    <Dialog open={isOpen} onOpenChange={changeOpen}>
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent data-slot="link-issue-dialog" className={cn("sm:max-w-lg", className)}>
        <DialogHeader>
          <DialogTitle>Link issue</DialogTitle>
          <DialogDescription>Search for an issue and choose how it is related.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
          <Input
            aria-label="Search issues"
            placeholder="Search by key or title"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="pl-8"
          />
        </div>
        <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-2">
          <label htmlFor="link-relation" className="text-xs text-muted-foreground">
            Relation
          </label>
          <Select value={relation} onValueChange={(value) => setRelation(value as IssueRelation)}>
            <SelectTrigger id="link-relation" aria-label="Relation">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {RELATIONS.map((item) => (
                <SelectItem key={item} value={item}>
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div
          data-slot="link-issue-results"
          role="listbox"
          aria-label="Issues"
          className="max-h-56 overflow-y-auto rounded-lg border border-border"
        >
          {searching ? <p className="p-3 text-sm text-muted-foreground">Searching…</p> : null}
          {!searching && results.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">{term ? <>No issues match “{query}”.</> : "No issues found."}</p>
          ) : null}
          {results.map((issue) => (
            <button
              key={issue.id}
              type="button"
              role="option"
              aria-selected={issue.id === selectedId}
              onClick={() => setSelectedId(issue.id)}
              className="flex h-9 w-full items-center gap-2 border-b border-border px-2 text-left text-sm outline-none last:border-b-0 hover:bg-accent data-[selected=true]:bg-primary-subtle"
              data-selected={issue.id === selectedId}
            >
              <TypeDot type={issue.type} />
              <IssueKey projectKey={issue.projectKey} number={issue.number} />
              <span className="min-w-0 flex-1 truncate">{issue.title}</span>
              <StatusLozenge status={issue.status} />
            </button>
          ))}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={() => changeOpen(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={!selected || linking} onClick={() => void link()}>
            {linking ? "Linking…" : "Link issue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { LinkIssueDialog };
