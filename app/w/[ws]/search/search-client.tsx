"use client";

import { FileText, Search, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shell/page-header";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { IssueKey } from "@/components/ui/issue-meta";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type Filters = { project?: string; space?: string; type?: string; status?: string; assignee?: string };
type FilterKey = keyof Filters;
type Option = { value: string; label: string };
type Tab = "all" | "issues" | "pages";
type IssueResult = {
  id: string;
  projectKey: string;
  number: number;
  key: string;
  title: string;
  snippet: string;
  status: "todo" | "in_progress" | "done";
  assignee: { id: string; name: string } | null;
  projectName: string;
};
type PageResult = {
  id: string;
  title: string;
  spaceKey: string;
  spaceName: string;
  path: string;
  snippet: string;
  editor: string;
  date: string;
};

const TYPE_OPTIONS: Option[] = [
  { value: "story", label: "Story" },
  { value: "bug", label: "Bug" },
  { value: "task", label: "Task" },
  { value: "epic", label: "Epic" },
];
const STATUS_OPTIONS: Option[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
];

function IssueResults({ results, base }: { results: IssueResult[]; base: string }) {
  return (
    <div className="divide-y divide-border rounded-lg border border-border bg-card">
      {results.map((result) => (
        <Link
          key={result.id}
          href={`${base}/issues/${result.key}`}
          className="flex items-start gap-3 px-3 py-2 transition-colors hover:bg-accent/60"
        >
          <IssueKey projectKey={result.projectKey} number={result.number} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{result.title}</p>
            <p className="truncate text-xs text-muted-foreground">{result.snippet}</p>
          </div>
          <StatusLozenge status={result.status} />
          {result.assignee ? (
            <UserAvatar name={result.assignee.name} id={result.assignee.id} className="size-6" />
          ) : (
            <span className="w-6 text-center text-xs text-muted-foreground">—</span>
          )}
          <span className="w-24 shrink-0 truncate text-right text-xs text-muted-foreground">{result.projectName}</span>
        </Link>
      ))}
    </div>
  );
}

function PageResults({ results, base }: { results: PageResult[]; base: string }) {
  return (
    <div className="divide-y divide-border rounded-lg border border-border bg-card">
      {results.map((result) => (
        <Link
          key={result.id}
          href={`${base}/wiki/${result.spaceKey}/${result.id}`}
          className="flex items-start gap-3 px-3 py-2 transition-colors hover:bg-accent/60"
        >
          <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{result.title}</p>
            <p className="truncate text-xs text-muted-foreground">{result.path}</p>
            <p className="truncate text-xs text-muted-foreground">{result.snippet}</p>
          </div>
          <span className="w-24 shrink-0 truncate text-right text-xs text-muted-foreground">{result.spaceName}</span>
          <span className="w-20 shrink-0 text-right text-xs text-muted-foreground">{result.editor}</span>
          <span className="w-14 shrink-0 text-right text-xs text-muted-foreground">{result.date}</span>
        </Link>
      ))}
    </div>
  );
}

export function SearchClient({
  q,
  filters,
  issueResults,
  pageResults,
  projectOptions,
  spaceOptions,
  peopleOptions,
  aiEnabled,
  base,
}: {
  q: string;
  filters: Filters;
  issueResults: IssueResult[];
  pageResults: PageResult[];
  projectOptions: Option[];
  spaceOptions: Option[];
  peopleOptions: Option[];
  aiEnabled: boolean;
  base: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");

  const groups: { key: FilterKey; label: string; options: Option[] }[] = [
    { key: "project", label: "Project", options: projectOptions },
    { key: "space", label: "Space", options: spaceOptions },
    { key: "type", label: "Type", options: TYPE_OPTIONS },
    { key: "status", label: "Status", options: STATUS_OPTIONS },
    { key: "assignee", label: "Assignee", options: peopleOptions },
  ];

  function navigate(nextQuery: string, nextFilters: Filters) {
    const params = new URLSearchParams();
    if (nextQuery) params.set("q", nextQuery);
    for (const [key, value] of Object.entries(nextFilters)) {
      if (value) params.set(key, value);
    }
    const search = params.toString();
    router.push(`${base}/search${search ? `?${search}` : ""}`);
  }

  function toggleFilter(key: FilterKey, value: string) {
    navigate(q, { ...filters, [key]: filters[key] === value ? undefined : value });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    navigate(String(data.get("q") ?? "").trim(), filters);
  }

  const hasIssues = issueResults.length > 0;
  const hasPages = pageResults.length > 0;
  const hasResults = (tab !== "pages" && hasIssues) || (tab !== "issues" && hasPages);

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader
        title="Search"
        meta={q ? `Results for “${q}”` : "Search issues and wiki pages"}
        actions={
          <Button
            variant="secondary"
            disabled={!aiEnabled}
            title={aiEnabled ? undefined : "AI is disabled for this workspace"}
            onClick={() => toast.success("Asking AI", { description: q ? `About “${q}”` : "These search results" })}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            Ask AI about this
          </Button>
        }
      />

      <form onSubmit={submit} className="flex max-w-xl items-center gap-2">
        <Input name="q" defaultValue={q} placeholder="Search by word, title or key (e.g. ENG-42)" aria-label="Search query" />
        <Button type="submit" variant="secondary" size="icon" aria-label="Submit search">
          <Search className="size-4" aria-hidden="true" />
        </Button>
      </form>

      <div className="flex flex-col gap-2">
        {groups.map((group) => (
          <div key={group.key} className="flex flex-wrap items-center gap-1">
            <span className="w-16 shrink-0 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{group.label}</span>
            {group.options.map((option) => {
              const active = filters[group.key] === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleFilter(group.key, option.value)}
                  className={cn(
                    "flex h-7 items-center gap-1 rounded-full border px-2 text-xs transition-colors",
                    active
                      ? "border-primary bg-primary-subtle text-primary-strong"
                      : "border-border bg-card text-muted-foreground hover:bg-accent",
                  )}
                >
                  {option.label}
                  {active ? <X className="size-4" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)}>
        <TabsList>
          <TabsTrigger value="all">All</TabsTrigger>
          <TabsTrigger value="issues">Issues</TabsTrigger>
          <TabsTrigger value="pages">Pages</TabsTrigger>
        </TabsList>
        {(["all", "issues", "pages"] as const).map((value) => (
          <TabsContent key={value} value={value} className="flex flex-col gap-4 pt-4">
            {!hasResults ? (
              <EmptyState
                icon={<Search />}
                title={q ? "No results. Check the spelling or clear a filter." : "Search issues and pages by title, key or text."}
                action={
                  <Button variant="secondary" onClick={() => navigate(q, {})}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <>
                {tab !== "pages" && hasIssues ? (
                  <section className="flex flex-col gap-2">
                    <h2 className="text-base font-semibold">Issues</h2>
                    <IssueResults results={issueResults} base={base} />
                  </section>
                ) : null}
                {tab !== "issues" && hasPages ? (
                  <section className="flex flex-col gap-2">
                    <h2 className="text-base font-semibold">Pages</h2>
                    <PageResults results={pageResults} base={base} />
                  </section>
                ) : null}
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
    </main>
  );
}
