"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { listMeetingsAction } from "@/app/actions/meetings";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format/date";
import { groupMeetingsByDay } from "@/lib/meetings/group";
import { MEETING_KINDS, type MeetingKind, type MeetingListItemView, type MeetingListPage, type MeetingScope } from "@/lib/meetings/types";
import { cn } from "@/lib/utils";
import { MeetingRow } from "./meeting-list-row";

type Props = {
  ws: string;
  workspaceId: string;
  /** Projects the viewer can see: the tag filter's options. */
  projects: { key: string; name: string }[];
  /** The active project tag filter, if any. */
  projectKey?: string;
  /** First page of each list; "Load more" fetches the rest from the cursor. */
  upcoming: MeetingListPage;
  past: MeetingListPage;
  /** Spaces the viewer can create pages in: "New meeting" needs one for the agenda page. */
  spaces: { key: string; name: string }[];
  canCreate: boolean;
  showArchived?: boolean;
  /** Server-applied filters, kept in the URL and on Load more. */
  search?: string;
  kind?: MeetingKind;
  /** Today in the viewer's saved time zone (`YYYY-MM-DD`), so grouping matches the server's upcoming/past split. */
  today?: string;
  /** The viewer's saved time zone, for the time column. */
  timeZone?: string;
};

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Workspace meeting list: day-grouped upcoming, past with Load more, server-side search, kind and project filters. */
export function MeetingsClient({
  ws,
  workspaceId,
  projects,
  projectKey,
  upcoming: firstUpcoming,
  past: firstPast,
  spaces,
  canCreate,
  showArchived = false,
  search = "",
  kind,
  today: todayProp,
  timeZone,
}: Props) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const router = useRouter();
  const [lists, setLists] = React.useState({ upcoming: firstUpcoming, past: firstPast });
  const [loadingScope, setLoadingScope] = React.useState<MeetingScope | null>(null);
  const [query, setQuery] = React.useState(search);
  const [filtering, startFiltering] = React.useTransition();

  // A server refresh (for example after creating a meeting) brings new first pages.
  React.useEffect(() => {
    setLists({ upcoming: firstUpcoming, past: firstPast });
  }, [firstUpcoming, firstPast]);
  // Back/forward and "Clear filters" change the URL under the input.
  React.useEffect(() => setQuery(search), [search]);

  const listUrl = `/w/${ws}/meetings`;
  type Filters = { q?: string; kind?: MeetingKind | null; archived?: boolean; project?: string | null };
  const filterParams = (next: Filters) => {
    const params = new URLSearchParams();
    const q = (next.q ?? query).trim();
    // `null` clears the kind; `undefined` keeps it (so changing the search never drops the chip).
    const nextKind = next.kind === null ? undefined : (next.kind ?? kind);
    const nextArchived = next.archived ?? showArchived;
    // `null` clears the project filter; `undefined` keeps it.
    const nextProject = next.project === null ? undefined : (next.project ?? projectKey);
    if (q) params.set("q", q);
    if (nextKind) params.set("kind", nextKind);
    if (nextProject) params.set("project", nextProject);
    if (nextArchived) params.set("archived", "1");
    return params.toString();
  };
  const applyFilters = (next: Filters) => {
    const qs = filterParams(next);
    startFiltering(() => router.push(`${listUrl}${qs ? `?${qs}` : ""}`));
  };
  const filtered = Boolean(search || kind || projectKey);
  const newHref = `${listUrl}/new${projectKey ? `?project=${projectKey}` : ""}`;

  const loadMore = async (scope: MeetingScope) => {
    const cursor = lists[scope].nextCursor;
    if (loadingScope || !cursor) return;
    setLoadingScope(scope);
    try {
      const result = await listMeetingsAction({
        workspaceId,
        projectKey,
        scope,
        cursor,
        includeArchived: showArchived,
        query: search || undefined,
        kind,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      const page = result.data;
      setLists((prev) => {
        const known = new Set(prev[scope].items.map((m) => m.id));
        return {
          ...prev,
          [scope]: { items: [...prev[scope].items, ...page.items.filter((m) => !known.has(m.id))], nextCursor: page.nextCursor },
        };
      });
    } catch {
      toast.error(t("loadMoreFailed"));
    } finally {
      setLoadingScope(null);
    }
  };

  const list = (items: MeetingListItemView[]) => (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card" data-slot="meeting-list">
      {items.map((meeting) => (
        <MeetingRow
          key={meeting.id}
          meeting={meeting}
          href={`${listUrl}/${meeting.id}`}
          locale={locale}
          timeZone={timeZone}
          t={t}
        />
      ))}
    </ul>
  );

  const loadMoreButton = (scope: MeetingScope) =>
    lists[scope].nextCursor ? (
      <div className="flex justify-center">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={loadingScope !== null}
          aria-busy={loadingScope === scope || undefined}
          onClick={() => void loadMore(scope)}
        >
          {t("loadMore")}
        </Button>
      </div>
    ) : null;

  // Upcoming is grouped by day: Today, Tomorrow, then the date.
  const today = todayProp ?? dayKey(new Date());
  const groups = groupMeetingsByDay(lists.upcoming.items, today, {
    today: t("dateToday"),
    tomorrow: t("tomorrow"),
    date: (iso) => formatDate(iso, locale, "UTC"),
  });

  const empty = lists.upcoming.items.length === 0 && lists.past.items.length === 0;

  return (
    <div className="flex flex-col gap-3" data-slot="meetings-list-page" aria-busy={filtering || undefined}>
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="w-full sm:w-56"
          onSubmit={(event) => {
            event.preventDefault();
            applyFilters({ q: query });
          }}
        >
          <Input
            type="search"
            value={query}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchPlaceholder")}
            onChange={(event) => setQuery(event.target.value)}
          />
        </form>
        <div className="flex flex-wrap items-center gap-1">
          {MEETING_KINDS.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={kind === entry}
              onClick={() => applyFilters({ kind: kind === entry ? null : entry })}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
                kind === entry ? "bg-primary-subtle font-medium text-primary-strong" : "text-muted-foreground",
              )}
            >
              {t(`kind.${entry}`)}
            </button>
          ))}
        </div>
        <select
          aria-label={t("filterProject")}
          value={projectKey ?? ""}
          onChange={(event) => applyFilters({ project: event.target.value || null })}
          className="h-8 rounded-lg border border-border bg-card px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <option value="">{t("allProjects")}</option>
          {projects.map((project) => (
            <option key={project.key} value={project.key}>
              {project.name} ({project.key})
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-pressed={showArchived}
          onClick={() => applyFilters({ archived: !showArchived })}
          className={cn(
            "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
            showArchived ? "bg-primary-subtle font-medium text-primary-strong" : "text-muted-foreground",
          )}
        >
          {t("showArchived")}
        </button>
        <span className="flex-1" />
        {canCreate && spaces.length === 0 ? <span className="text-xs text-muted-foreground">{t("noEditableSpace")}</span> : null}
        {canCreate ? (
          spaces.length === 0 ? (
            <Button type="button" size="sm" disabled>
              {t("new")}
            </Button>
          ) : (
            <Button asChild size="sm">
              <Link href={newHref}>{t("new")}</Link>
            </Button>
          )
        ) : null}
      </div>

      {empty ? (
        <EmptyState
          title={filtered ? t("noMatches") : t("empty")}
          action={
            filtered ? (
              <Button type="button" variant="secondary" onClick={() => applyFilters({ q: "", kind: null, project: null })}>
                {t("clearFilters")}
              </Button>
            ) : canCreate && spaces.length > 0 ? (
              <Button asChild>
                <Link href={newHref}>{t("new")}</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {groups.length > 0 ? (
            <section aria-label={t("upcoming")} className="flex flex-col gap-3">
              {groups.map((group) => (
                <div key={group.key} className="flex flex-col gap-2">
                  <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{group.label}</h3>
                  {list(group.items)}
                </div>
              ))}
              {loadMoreButton("upcoming")}
            </section>
          ) : null}
          {lists.past.items.length > 0 ? (
            <section aria-label={t("past")} className="flex flex-col gap-2">
              <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("past")}</h3>
              {list(lists.past.items)}
              {loadMoreButton("past")}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
