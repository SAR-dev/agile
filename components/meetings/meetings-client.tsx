"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { listMeetingsAction } from "@/app/actions/meetings";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format/date";
import type { MeetingListPage, MeetingScope } from "@/lib/meetings/types";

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
};

/** Meeting list for one project; "New meeting" opens the new-meeting page. */
export function MeetingsClient({
  ws,
  workspaceId,
  projectKey,
  upcoming: firstUpcoming,
  past: firstPast,
  spaces,
  canCreate,
  showArchived = false,
}: Props) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const [lists, setLists] = React.useState({ upcoming: firstUpcoming, past: firstPast });
  const [loadingScope, setLoadingScope] = React.useState<MeetingScope | null>(null);

  // A server refresh (for example after creating a meeting) brings new first pages.
  React.useEffect(() => {
    setLists({ upcoming: firstUpcoming, past: firstPast });
  }, [firstUpcoming, firstPast]);

  const loadMore = async (scope: MeetingScope) => {
    const cursor = lists[scope].nextCursor;
    if (loadingScope || !cursor) return;
    setLoadingScope(scope);
    try {
      const result = await listMeetingsAction({ workspaceId, projectKey, scope, cursor, includeArchived: showArchived });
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

  const renderSection = (scope: MeetingScope, label: string) => {
    const { items, nextCursor } = lists[scope];
    return items.length === 0 ? null : (
      <section key={label} aria-label={label} className="flex flex-col gap-2">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</h3>
        <ul className="divide-y divide-border rounded-lg border border-border bg-card" data-slot="meeting-list">
          {items.map((meeting) => (
            <li key={meeting.id}>
              <Link
                href={`/w/${ws}/p/${projectKey}/meetings/${meeting.id}`}
                className="flex min-h-9 flex-wrap items-center gap-2 px-3 py-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{meeting.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatDate(meeting.meetingDate, locale)}
                  {meeting.startsAt
                    ? ` · ${new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(new Date(meeting.startsAt))}`
                    : ""}
                  {meeting.kind !== "other" ? ` · ${t(`kind.${meeting.kind}`)}` : ""}
                </span>
                <span className="flex shrink-0 items-center gap-1" title={t("attendees")}>
                  {meeting.attendees.slice(0, 4).map((person) => (
                    <UserAvatar key={person.id} id={person.id} name={person.name} src={person.avatarUrl} className="size-6" />
                  ))}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {meeting.actionItemCount > 0
                    ? t("openActionItems", { open: meeting.openActionItemCount, total: meeting.actionItemCount })
                    : null}
                </span>
                {meeting.archivedAt ? <span className="shrink-0 text-xs text-muted-foreground">{t("archived")}</span> : null}
                {meeting.agendaState === "missing" ? (
                  <span className="shrink-0 text-xs text-muted-foreground">{t("agendaMissing")}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
        {nextCursor ? (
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
        ) : null}
      </section>
    );
  };

  return (
    <div className="flex flex-col gap-3" data-slot="meetings-list-page">
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={showArchived ? `/w/${ws}/p/${projectKey}/meetings` : `/w/${ws}/p/${projectKey}/meetings?archived=1`}
          aria-pressed={showArchived}
          className={
            "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 " +
            (showArchived ? "bg-primary-subtle font-medium text-primary-strong" : "text-muted-foreground")
          }
        >
          {t("showArchived")}
        </Link>
        <span className="flex-1" />
        {canCreate && spaces.length === 0 ? <span className="text-xs text-muted-foreground">{t("noEditableSpace")}</span> : null}
        {canCreate ? (
          spaces.length === 0 ? (
            <Button type="button" size="sm" disabled>
              {t("new")}
            </Button>
          ) : (
            <Button asChild size="sm">
              <Link href={`/w/${ws}/p/${projectKey}/meetings/new`}>{t("new")}</Link>
            </Button>
          )
        ) : null}
      </div>
      {lists.upcoming.items.length === 0 && lists.past.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          {renderSection("upcoming", t("upcoming"))}
          {renderSection("past", t("past"))}
        </>
      )}
    </div>
  );
}
