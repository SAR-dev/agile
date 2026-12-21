"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { formatCommentTime } from "@/components/comments/comment-time";
import { SummaryList } from "@/components/disclosure/summary-list";
import { PersonLink } from "@/components/people/person-link";
import { UserAvatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/format/date";
import { cn } from "@/lib/utils";
import {
  ACTIVITY_INITIAL,
  ACTIVITY_STEP,
  type ActivityDay,
  type ActivityEntry,
  type ActivityEvent,
  dayKey,
  groupActivity,
  groupByDay,
  pageEntries,
} from "./activity-groups";

export type { ActivityEvent } from "./activity-groups";

/** The next page of history: events older than the one with id `before`, newest first. */
export type LoadOlderActivity = (before: string) => Promise<{ events: ActivityEvent[]; hasMore: boolean }>;

type ActivityLogItemProps = { entry: ActivityEntry; timeZone?: string; className?: string };

/** One entry: the person's avatar, one sentence (or a short list of changes), and the time on the right. */
function ActivityLogItem({ entry, timeZone, className }: ActivityLogItemProps) {
  const t = useTranslations("issues");
  const locale = useLocale();
  const [first] = entry.changes;
  const single = entry.changes.length === 1;
  return (
    <div data-slot="activity-log-item" className={cn("flex items-start gap-2 py-1.5", className)}>
      <PersonLink id={entry.actor.id} className="h-fit shrink-0">
        <UserAvatar id={entry.actor.id} name={entry.actor.name} src={entry.actor.avatarUrl} className="size-6 shrink-0" />
      </PersonLink>
      <div className="min-w-0 flex-1 pt-0.5 text-sm">
        <p className="break-words">
          <PersonLink id={entry.actor.id} className="">
            <span className="font-semibold">{entry.actor.name}</span>
          </PersonLink>{" "}
          {single ? (
            <>
              {first?.action}
              {first?.detail ? <span className="ml-1.5 text-muted-foreground">{first.detail}</span> : null}
            </>
          ) : (
            t("activityUpdated")
          )}
        </p>
        {single ? null : (
          <SummaryList
            items={entry.changes}
            getKey={(change) => change.id}
            variant="more"
            label={t("activityChanges")}
            renderItems={(visible) => (
              <ul aria-label={t("activityChanges")} className="mt-0.5 list-disc space-y-0.5 pl-5 marker:text-muted-foreground">
                {visible.map((change) => (
                  <li key={change.id} className="break-words">
                    {change.action}
                    {change.detail ? <span className="ml-1.5 text-muted-foreground">{change.detail}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          />
        )}
      </div>
      <time
        dateTime={entry.at}
        title={formatDateTime(entry.at, locale, timeZone)}
        suppressHydrationWarning
        className="shrink-0 pt-1 text-xs text-muted-foreground"
      >
        {formatCommentTime(entry.at, locale)}
      </time>
    </div>
  );
}

function useDayHeading(timeZone?: string) {
  const t = useTranslations("issues");
  const locale = useLocale();
  return (day: ActivityDay): string => {
    if (day.kind === "today") return t("activityToday");
    if (day.kind === "yesterday") return t("activityYesterday");
    const sameYear = day.key.slice(0, 4) === dayKey(Date.now(), timeZone).slice(0, 4);
    return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: sameYear ? undefined : "numeric", timeZone }).format(
      new Date(day.at),
    );
  };
}

type ActivityLogProps = {
  /** Newest first. */
  events: ActivityEvent[];
  /** More history exists past `events`, so `Show older` can ask `loadOlder` for it. */
  hasMore?: boolean;
  loadOlder?: LoadOlderActivity;
  /** IANA zone for day headings and tooltips; the browser's zone when omitted. */
  timeZone?: string;
  className?: string;
};

const SHOW_MORE_CLASS =
  "inline-flex min-h-6 items-center self-start rounded-md px-1 text-xs font-medium text-primary-strong outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60 pointer-coarse:min-h-11";

/**
 * The issue's history: the latest 10 entries under day headings, `Show N older` for the rest of the
 * loaded window and, past it, a page at a time from the server. Several changes by one person
 * within five minutes read as one entry.
 */
function ActivityLog({ events, hasMore = false, loadOlder, timeZone, className }: ActivityLogProps) {
  const t = useTranslations("issues");
  const headingFor = useDayHeading(timeZone);
  const [older, setOlder] = React.useState<ActivityEvent[]>([]);
  const [serverHasMore, setServerHasMore] = React.useState(hasMore);
  const [visibleCount, setVisibleCount] = React.useState(ACTIVITY_INITIAL);
  const [loading, setLoading] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  const all = React.useMemo(() => {
    const seen = new Set(events.map((event) => event.id));
    return [...events, ...older.filter((event) => !seen.has(event.id))];
  }, [events, older]);
  const entries = React.useMemo(() => groupActivity(all), [all]);
  const { visible, remaining } = pageEntries(entries, visibleCount);
  const canLoadFromServer = serverHasMore && loadOlder !== undefined;

  const showOlder = async () => {
    if (remaining > 0) {
      setVisibleCount((count) => count + ACTIVITY_STEP);
      return;
    }
    const oldest = all.at(-1);
    if (!loadOlder || !oldest || loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const page = await loadOlder(oldest.id);
      setOlder((current) => [...current, ...page.events]);
      setServerHasMore(page.hasMore);
      setVisibleCount((count) => count + ACTIVITY_STEP);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  // Nothing beyond creation: one quiet line, no headings or timeline.
  const quiet = entries.length === 1 && !canLoadFromServer;
  return (
    <section data-slot="activity-log" className={cn("flex flex-col gap-1", className)}>
      <h3 className="sr-only">{t("activity")}</h3>
      {entries.length === 0 ? (
        <EmptyState title={t("noActivity")} />
      ) : quiet && entries[0] ? (
        <ActivityLogItem entry={entries[0]} timeZone={timeZone} />
      ) : (
        groupByDay(visible, Date.now(), timeZone).map((day) => (
          <div key={day.key} className="flex flex-col">
            <h4 suppressHydrationWarning className="mt-2 mb-0.5 text-xs font-medium text-muted-foreground first:mt-0">
              {headingFor(day)}
            </h4>
            <ol className="flex flex-col">
              {day.entries.map((entry) => (
                <li key={entry.id}>
                  <ActivityLogItem entry={entry} timeZone={timeZone} />
                </li>
              ))}
            </ol>
          </div>
        ))
      )}
      {remaining > 0 || canLoadFromServer ? (
        <button type="button" onClick={showOlder} disabled={loading} aria-busy={loading} className={SHOW_MORE_CLASS}>
          {remaining > 0 ? t("activityShowOlderCount", { count: remaining }) : t("activityShowOlder")}
        </button>
      ) : null}
      {failed ? (
        <p role="alert" className="text-xs text-destructive">
          {t("activityLoadFailed")}
        </p>
      ) : null}
    </section>
  );
}

export { ActivityLog, ActivityLogItem };
