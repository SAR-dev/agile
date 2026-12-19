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
import { MEETING_KINDS, type MeetingKind, type MeetingListItemView, type MeetingListPage, type MeetingScope } from "@/lib/meetings/types";
import { cn } from "@/lib/utils";
import { MeetingRow } from "./meeting-list-row";

type Props = {
  ws: string;
  workspaceId: string;
  projectKey: string;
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
};

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** Meeting list for one project: day-grouped upcoming, past with Load more, server-side search and kind filter. */
export function MeetingsClient({
  ws,
  workspaceId,
  projectKey,
  upcoming: firstUpcoming,
  past: firstPast,
  spaces,
  canCreate,
  showArchived = false,
  search = "",
  kind,
}: Props) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const router = useRouter();
  const [lists, setLists] = React.useState({ upcoming: firstUpcoming, past: firstPast });
  const [loadingScope, setLoadingScope] = React.useState<MeetingScope | null>(null);
  const [query, setQuery] = React.useState(search);

  // A server refresh (for example after creating a meeting) brings new first pages.
  React.useEffect(() => {
    setLists({ upcoming: firstUpcoming, past: firstPast });
  }, [firstUpcoming, firstPast]);

  const listUrl = `/w/${ws}/p/${projectKey}/meetings`;
  const filterParams = (next: { q?: string; kind?: MeetingKind; archived?: boolean }) => {
    const params = new URLSearchParams();
    const q = (next.q ?? query).trim();
    const nextKind = next.kind ?? kind;
    const nextArchived = next.archived ?? showArchived;
    if (q) params.set("q", q);
    if (nextKind) params.set("kind", nextKind);
    if (nextArchived) params.set("archived", "1");
    return params.toString();
  };
  const applyFilters = (next: { q?: string; kind?: MeetingKind; archived?: boolean }) => {
    const qs = filterParams(next);
    router.push(`${listUrl}${qs ? `?${qs}` : ""}`);
  };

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
        <MeetingRow key={meeting.id} meeting={meeting} href={`/w/${ws}/p/${projectKey}/meetings/${meeting.id}`} locale={locale} t={t} />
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
  const today = dayKey(new Date());
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = dayKey(tomorrowDate);
  const groups: { label: string; items: MeetingListItemView[] }[] = [];
  for (const meeting of lists.upcoming.items) {
    const label =
      meeting.meetingDate === today
        ? t("dateToday")
        : meeting.meetingDate === tomorrow
          ? t("tomorrow")
          : formatDate(meeting.meetingDate, locale);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(meeting);
    else groups.push({ label, items: [meeting] });
  }

  const empty = lists.upcoming.items.length === 0 && lists.past.items.length === 0;

  return (
    <div className="flex flex-col gap-3" data-slot="meetings-list-page">
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="w-56"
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
              onClick={() => applyFilters({ kind: kind === entry ? undefined : entry })}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
                kind === entry ? "bg-primary-subtle font-medium text-primary-strong" : "text-muted-foreground",
              )}
            >
              {t(`kind.${entry}`)}
            </button>
          ))}
        </div>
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
              <Link href={`${listUrl}/new`}>{t("new")}</Link>
            </Button>
          )
        ) : null}
      </div>

      {empty ? (
        <EmptyState
          title={t("empty")}
          action={
            canCreate && spaces.length > 0 ? (
              <Button asChild>
                <Link href={`${listUrl}/new`}>{t("new")}</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {groups.length > 0 ? (
            <section aria-label={t("upcoming")} className="flex flex-col gap-3">
              {groups.map((group) => (
                <div key={group.label} className="flex flex-col gap-2">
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
