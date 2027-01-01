"use client";

import { CalendarDays, FileText, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { searchTicketsPageAction } from "@/app/actions/search";
import { deleteSavedFilterAction, saveSavedFilterAction } from "@/app/actions/tickets";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { SavedViewMenu } from "@/components/tickets/saved-view-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { ResultCount } from "@/components/ui/result-count";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TicketKey } from "@/components/ui/ticket-meta";
import { VerificationBadge } from "@/components/wiki/verification-badge";
import { cn } from "@/lib/utils";

type Filters = { project?: string; space?: string; type?: string; status?: string; assignee?: string };
type FilterKey = keyof Filters;
type Option = { value: string; label: string };
type Tab = "all" | "tickets" | "pages" | "meetings";
type TicketResult = {
  id: string;
  projectKey: string;
  number: number;
  key: string;
  title: string;
  snippet: string;
  snippetParts?: import("@/lib/search/snippet").SnippetPart[];
  status: string;
  statusName: string;
  category: StatusCategory;
  assignee: { id: string; name: string; avatarUrl?: string | null } | null;
  projectName: string;
};
type PageResult = {
  id: string;
  title: string;
  spaceKey: string;
  spaceName: string;
  path: string;
  snippet: string;
  snippetParts?: import("@/lib/search/snippet").SnippetPart[];
  editor: string;
  date: string;
  verificationState?: import("@/lib/wiki/verification-state").VerificationState;
};

type MeetingResult = {
  id: string;
  title: string;
  meetingDate: string;
  startsAt: string | null;
  projectKey: string | null;
  projectName: string | null;
  snippet: string;
  snippetParts?: import("@/lib/search/snippet").SnippetPart[];
};

function MeetingResults({ results, base }: { results: MeetingResult[]; base: string }) {
  return (
    <div className="divide-y divide-border rounded-lg border border-border bg-card">
      {results.map((result) => (
        <Link
          key={result.id}
          href={`${base}/meetings/${result.id}`}
          className="flex items-start gap-3 px-3 py-2 transition-colors hover:bg-accent/60"
        >
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{result.title}</p>
            <SearchResultSnippet snippet={result.snippet} snippetParts={result.snippetParts} />
          </div>
          <span className="w-24 shrink-0 truncate text-right text-xs text-muted-foreground">
            {[result.projectName, result.meetingDate].filter(Boolean).join(" · ")}
          </span>
        </Link>
      ))}
    </div>
  );
}

/** Snippet with query terms highlighted as plain-text parts (never raw HTML). */
function SearchResultSnippet({ snippet, snippetParts }: { snippet: string; snippetParts?: TicketResult["snippetParts"] }) {
  const parts = snippetParts && snippetParts.length > 0 ? snippetParts : [{ text: snippet, highlight: false, offset: 0 }];
  return (
    <p className="truncate text-xs text-muted-foreground">
      {parts.map((part) =>
        part.highlight ? (
          <mark key={part.offset} className="rounded-sm bg-primary-subtle px-0.5 text-primary-strong">
            {part.text}
          </mark>
        ) : (
          <span key={part.offset}>{part.text}</span>
        ),
      )}
    </p>
  );
}

function TicketResults({ results, base }: { results: TicketResult[]; base: string }) {
  return (
    <div className="divide-y divide-border rounded-lg border border-border bg-card">
      {results.map((result) => (
        <Link
          key={result.id}
          href={`${base}/tickets/${result.key}`}
          className="flex items-start gap-3 px-3 py-2 transition-colors hover:bg-accent/60"
        >
          <TicketKey projectKey={result.projectKey} number={result.number} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm">{result.title}</p>
            <SearchResultSnippet snippet={result.snippet} snippetParts={result.snippetParts} />
          </div>
          <StatusLozenge category={result.category} label={result.statusName} />
          {result.assignee ? (
            <UserAvatar name={result.assignee.name} id={result.assignee.id} src={result.assignee.avatarUrl} className="size-6" />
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
            <p className="flex items-center gap-2 truncate text-sm">
              <span className="truncate">{result.title}</span>
              {result.verificationState ? <VerificationBadge state={result.verificationState} /> : null}
            </p>
            <p className="truncate text-xs text-muted-foreground">{result.path}</p>
            <SearchResultSnippet snippet={result.snippet} snippetParts={result.snippetParts} />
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
  ws,
  q,
  sort,
  nextTicketCursor,
  filters,
  savedViews,
  ticketResults,
  pageResults,
  meetingResults,
  ticketTotal,
  pageTotal,
  projectOptions,
  spaceOptions,
  peopleOptions,
  statusOptions,
  base,
  workspaceId,
}: {
  ws: string;
  workspaceId: string;
  q: string;
  sort: string;
  nextTicketCursor: string | null;
  filters: Filters;
  savedViews: { id: string; name: string; mine: boolean; params: Record<string, string> }[];
  ticketResults: TicketResult[];
  pageResults: PageResult[];
  meetingResults: MeetingResult[];
  ticketTotal?: number;
  pageTotal?: number;
  projectOptions: Option[];
  spaceOptions: Option[];
  peopleOptions: Option[];
  statusOptions: Option[];
  base: string;
}) {
  const router = useRouter();
  const t = useTranslations("search");
  const te = useTranslations("enums");
  const tb = useTranslations("boardPage");
  const terr = useTranslations("errors");
  const [saveViewOpen, setSaveViewOpen] = useState(false);
  const [saveViewName, setSaveViewName] = useState("");
  const [savingView, setSavingView] = useState(false);
  const [saveViewError, setSaveViewError] = useState<string | null>(null);
  const [deleteViewTarget, setDeleteViewTarget] = useState<{ id: string; name: string } | null>(null);
  const [deletingViewId, setDeletingViewId] = useState<string | null>(null);
  const [activeViewId, setActiveViewId] = useState<string | undefined>(undefined);
  const [tab, setTab] = useState<Tab>("all");
  const typeOptions: Option[] = [
    { value: "story", label: te("ticketType.story") },
    { value: "bug", label: te("ticketType.bug") },
    { value: "task", label: te("ticketType.task") },
    { value: "epic", label: te("ticketType.epic") },
  ];
  const groups: { key: FilterKey; label: string; options: Option[] }[] = [
    { key: "project", label: t("project"), options: projectOptions },
    { key: "space", label: t("space"), options: spaceOptions },
    { key: "type", label: t("type"), options: typeOptions },
    { key: "status", label: t("status"), options: statusOptions },
    { key: "assignee", label: t("assignee"), options: peopleOptions },
  ];

  const [extraTickets, setExtraTickets] = useState<TicketResult[]>([]);
  const [cursor, setCursor] = useState<string | null>(nextTicketCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  // A fresh server result set (new query/filters/sort) resets accumulation.
  const [prevTicketResults, setPrevTicketResults] = useState(ticketResults);
  if (ticketResults !== prevTicketResults) {
    setPrevTicketResults(ticketResults);
    setExtraTickets([]);
    setCursor(nextTicketCursor);
  }
  const allTickets = [...ticketResults, ...extraTickets.filter((extra) => !ticketResults.some((known) => known.id === extra.id))];

  async function loadMoreTickets() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await searchTicketsPageAction({ ws, q, filters, sort, cursor });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setExtraTickets((prev) => [
        ...prev,
        ...result.data.tickets.filter((ticket) => ![...ticketResults, ...prev].some((known) => known.id === ticket.id)),
      ]);
      setCursor(result.data.nextTicketCursor);
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setLoadingMore(false);
    }
  }

  const applySavedView = (id: string) => {
    const view = savedViews.find((entry) => entry.id === id);
    if (!view) return;
    const params = view.params;
    const validSort = ["updated", "created", "due", "priority"].includes(params.sort ?? "") ? (params.sort as string) : "relevance";
    setActiveViewId(id);
    navigate(
      params.q ?? "",
      { project: params.project, space: params.space, type: params.type, status: params.status, assignee: params.assignee },
      validSort,
    );
    setActiveViewId(id);
  };

  const saveCurrentView = async () => {
    if (savingView) return;
    setSavingView(true);
    setSaveViewError(null);
    try {
      const result = await saveSavedFilterAction({
        workspaceId,
        name: saveViewName.trim(),
        shared: false,
        query: {
          version: 2,
          params: {
            ...(q ? { q } : {}),
            ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value)),
            ...(sort !== "relevance" ? { sort } : {}),
          },
        },
      });
      if (!result.ok) {
        if (result.error.fields?.name) {
          setSaveViewError(result.error.fields.name);
          setTimeout(() => document.getElementById("search-view-name")?.focus(), 0);
        }
        toast.error(result.error.message);
        return;
      }
      setSaveViewOpen(false);
      setSaveViewName("");
      toast.success(tb("viewSaved"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setSavingView(false);
    }
  };

  const deleteView = async (id: string) => {
    if (deletingViewId) return;
    setDeletingViewId(id);
    try {
      const result = await deleteSavedFilterAction({ workspaceId, id });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setDeleteViewTarget(null);
      if (activeViewId === id) setActiveViewId(undefined);
      toast.success(tb("viewDeleted"));
      router.refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setDeletingViewId(null);
    }
  };

  function navigate(nextQuery: string, nextFilters: Filters, nextSort: string = sort) {
    const params = new URLSearchParams();
    if (nextQuery) params.set("q", nextQuery);
    for (const [key, value] of Object.entries(nextFilters)) {
      if (value) params.set(key, value);
    }
    if (nextSort !== "relevance") params.set("sort", nextSort);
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

  const hasTickets = allTickets.length > 0;
  const hasPages = pageResults.length > 0;
  const hasMeetings = meetingResults.length > 0;
  const hasResults =
    tab === "all" ? hasTickets || hasPages || hasMeetings : tab === "tickets" ? hasTickets : tab === "pages" ? hasPages : hasMeetings;

  return (
    <>
      <PageHeader title={t("title")} meta={q ? t("resultsFor", { query: q }) : t("subtitle")} />
      <PageBody>
        <form onSubmit={submit} className="flex max-w-xl items-center gap-2">
          <Input name="q" defaultValue={q} placeholder={t("placeholder")} aria-label={t("queryAria")} />
          <Button type="submit" variant="secondary" size="icon" aria-label={t("submitAria")}>
            <Search className="size-4" aria-hidden="true" />
          </Button>
        </form>
        <p className="-mt-3 max-w-xl font-mono text-[11px] text-muted-foreground">{t("syntaxHint")}</p>

        <div className="flex items-center gap-2">
          <Label htmlFor="search-sort">{t("sortBy")}</Label>
          <Select value={sort} onValueChange={(value) => navigate(q, filters, value)}>
            <SelectTrigger id="search-sort" aria-label={t("sortBy")} className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="relevance">{t("sortRelevance")}</SelectItem>
              <SelectItem value="updated">{t("sortUpdated")}</SelectItem>
              <SelectItem value="created">{t("sortCreated")}</SelectItem>
              <SelectItem value="due">{t("sortDue")}</SelectItem>
              <SelectItem value="priority">{t("sortPriority")}</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex-1" />
          <SavedViewMenu
            views={savedViews}
            activeId={activeViewId}
            onSelect={applySavedView}
            onSaveCurrent={() => setSaveViewOpen(true)}
            onDelete={(id) => setDeleteViewTarget(savedViews.find((view) => view.id === id) ?? { id, name: "" })}
          />
        </div>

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
            <TabsTrigger value="all">{t("tabAll")}</TabsTrigger>
            <TabsTrigger value="tickets">{t("tickets")}</TabsTrigger>
            <TabsTrigger value="pages">{t("pages")}</TabsTrigger>
            <TabsTrigger value="meetings">{t("meetings")}</TabsTrigger>
          </TabsList>
          {(["all", "tickets", "pages", "meetings"] as const).map((value) => (
            <TabsContent key={value} value={value} className="flex flex-col gap-4 pt-4">
              {!hasResults ? (
                <EmptyState
                  icon={<Search />}
                  title={q ? t("noResults") : t("emptyQuery")}
                  action={
                    <Button variant="secondary" onClick={() => navigate(q, {})}>
                      {t("clearFilters")}
                    </Button>
                  }
                />
              ) : (
                <>
                  {(tab === "all" || tab === "tickets") && hasTickets ? (
                    <section className="flex flex-col gap-2">
                      <h2 className="text-base font-semibold">{t("tickets")}</h2>
                      <TicketResults results={allTickets} base={base} />
                      {ticketTotal !== undefined && allTickets.length > 0 ? (
                        <ResultCount
                          shown={allTickets.length}
                          total={ticketTotal}
                          onLoadMore={cursor ? () => void loadMoreTickets() : undefined}
                          loading={loadingMore}
                        />
                      ) : null}
                    </section>
                  ) : null}
                  {(tab === "all" || tab === "pages") && hasPages ? (
                    <section className="flex flex-col gap-2">
                      <h2 className="text-base font-semibold">{t("pages")}</h2>
                      <PageResults results={pageResults} base={base} />
                      {pageTotal !== undefined && pageTotal > pageResults.length ? (
                        <ResultCount shown={pageResults.length} total={pageTotal} />
                      ) : null}
                    </section>
                  ) : null}
                  {(tab === "all" || tab === "meetings") && hasMeetings ? (
                    <section className="flex flex-col gap-2">
                      <h2 className="text-base font-semibold">{t("meetings")}</h2>
                      <MeetingResults results={meetingResults} base={base} />
                    </section>
                  ) : null}
                </>
              )}
            </TabsContent>
          ))}
        </Tabs>
        <Dialog
          open={saveViewOpen}
          onOpenChange={(open) => {
            if (!open && savingView) return;
            setSaveViewOpen(open);
            if (!open) setSaveViewError(null);
          }}
        >
          <DialogContent className="sm:max-w-sm">
            <DialogHeader>
              <DialogTitle>{tb("saveViewTitle")}</DialogTitle>
              <DialogDescription className="sr-only">{tb("saveViewDescription")}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="search-view-name">{tb("viewName")}</Label>
              <Input
                id="search-view-name"
                value={saveViewName}
                maxLength={80}
                disabled={savingView}
                aria-invalid={saveViewError ? true : undefined}
                aria-describedby={saveViewError ? "search-view-name-error" : undefined}
                onChange={(event) => setSaveViewName(event.target.value)}
              />
              {saveViewError ? (
                <p id="search-view-name-error" role="alert" className="text-xs text-destructive">
                  {saveViewError}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" disabled={savingView || !saveViewName.trim()} onClick={() => void saveCurrentView()}>
                {tb("saveViewTitle")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        <AlertDialog
          open={deleteViewTarget !== null}
          onOpenChange={(open) => {
            if (!open && deletingViewId) return;
            if (!open) setDeleteViewTarget(null);
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{tb("deleteViewTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{tb("deleteViewBody")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deletingViewId !== null}>{tb("cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={deletingViewId !== null}
                aria-busy={deletingViewId !== null || undefined}
                onClick={(event) => {
                  event.preventDefault();
                  if (deleteViewTarget) void deleteView(deleteViewTarget.id);
                }}
              >
                {tb("deleteViewTitle")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </PageBody>
    </>
  );
}
