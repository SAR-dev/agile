"use client";

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { MeetingAttendeesCard } from "@/components/meetings/meeting-attendees-card";
import { emptyMeetingFormValues, MeetingForm } from "@/components/meetings/meeting-form";
import { MeetingRow } from "@/components/meetings/meeting-list-row";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { formatDate, todayISO } from "@/lib/format/date";
import { groupMeetingsByDay } from "@/lib/meetings/group";
import { MEETING_KINDS, type MeetingKind } from "@/lib/meetings/types";
import { cn } from "@/lib/utils";
import { DEMO_PEOPLE } from "./demo-ticket-data";
import { type DemoMeeting, demoMeetings } from "./meetings-demo-data";
import { MeetingAttachmentsDemo, MeetingDetail } from "./meetings-demos-extra";
import { Section } from "./section";

const CHIP = "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40";

/** The list page's rows, grouping, search, kind chips and archived toggle, filtering fixtures locally. */
function MeetingListDemo({
  meetings,
  today,
  selectedId,
  onSelect,
}: {
  meetings: DemoMeeting[];
  today: string;
  selectedId: string;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const [query, setQuery] = React.useState("");
  const [kind, setKind] = React.useState<MeetingKind | null>(null);
  const [archived, setArchived] = React.useState(false);

  const visible = meetings.filter(
    (m) => (archived || !m.archivedAt) && (!kind || m.kind === kind) && m.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const upcoming = visible.filter((m) => m.meetingDate >= today);
  const past = visible.filter((m) => m.meetingDate < today).reverse();
  const groups = groupMeetingsByDay(upcoming, today, {
    today: t("dateToday"),
    tomorrow: t("tomorrow"),
    date: (iso) => formatDate(iso, locale, "UTC"),
  });

  const list = (items: DemoMeeting[]) => (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card" data-slot="meeting-list">
      {items.map((meeting) => (
        <MeetingRow
          key={meeting.id}
          meeting={meeting}
          href={`#${meeting.id}`}
          locale={locale}
          timeZone="UTC"
          t={t}
          onNavigate={() => onSelect(meeting.id)}
          selected={meeting.id === selectedId}
        />
      ))}
    </ul>
  );
  const heading = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";

  return (
    <div className="flex flex-col gap-3" data-slot="meetings-list-demo">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          className="w-full sm:w-56"
          value={query}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="flex flex-wrap items-center gap-1">
          {MEETING_KINDS.map((entry) => (
            <button
              key={entry}
              type="button"
              aria-pressed={kind === entry}
              onClick={() => setKind(kind === entry ? null : entry)}
              className={cn(CHIP, kind === entry ? "bg-primary-subtle font-medium text-primary-strong" : "text-muted-foreground")}
            >
              {t(`kind.${entry}`)}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={archived}
          onClick={() => setArchived(!archived)}
          className={cn(CHIP, archived ? "bg-primary-subtle font-medium text-primary-strong" : "text-muted-foreground")}
        >
          {t("showArchived")}
        </button>
      </div>
      {visible.length === 0 ? (
        <EmptyState
          title={t("noMatches")}
          action={
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setQuery("");
                setKind(null);
              }}
            >
              {t("clearFilters")}
            </Button>
          }
        />
      ) : (
        <>
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label} className="flex flex-col gap-2">
              <h3 className={heading}>{group.label}</h3>
              {list(group.items)}
            </section>
          ))}
          {past.length > 0 ? (
            <section aria-label={t("past")} className="flex flex-col gap-2">
              <h3 className={heading}>{t("past")}</h3>
              {list(past)}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

/** The real create form, with its submit turned into a toast. */
function MeetingFormDemo({ today }: { today: string }) {
  const t = useTranslations("showcase.wikiExtra");
  return (
    <MeetingForm
      idPrefix="showcase-meeting"
      mode="create"
      initial={emptyMeetingFormValues("DOCS", today)}
      members={DEMO_PEOPLE}
      spaces={[
        { key: "DOCS", name: "Docs" },
        { key: "ENG", name: "Engineering" },
      ]}
      busy={false}
      submitLabel={t("meetingCreate")}
      onSubmit={(values) => {
        toast.success(t("meetingCreated"), { description: values.title });
      }}
    />
  );
}

export function MeetingsShowcase({ bare = false, compact = false }: { bare?: boolean; compact?: boolean } = {}) {
  const t = useTranslations("showcase.wikiExtra");
  // Fixtures are dated from the browser's today, so they are built after mount (never during SSR).
  const [today, setToday] = React.useState<string | null>(null);
  React.useEffect(() => setToday(todayISO()), []);
  const [meetings, setMeetings] = React.useState<DemoMeeting[]>([]);
  React.useEffect(() => {
    if (today) setMeetings(demoMeetings(today));
  }, [today]);
  const [selectedId, setSelectedId] = React.useState("m1");
  const [demoAttendees, setDemoAttendees] = React.useState<string[]>(["u1", "u2"]);
  const nextNumber = React.useRef(107);

  const selected = meetings.find((m) => m.id === selectedId) ?? meetings[0];
  const createActionItem = (itemId: string) => {
    const key = `ENG-${nextNumber.current}`;
    nextNumber.current += 1;
    setMeetings((current) =>
      current.map((meeting) =>
        meeting.id !== selected?.id
          ? meeting
          : { ...meeting, actionItems: meeting.actionItems.map((i) => (i.id === itemId ? { ...i, createdKey: key } : i)) },
      ),
    );
  };
  const caption = "text-xs font-semibold tracking-wide text-muted-foreground uppercase";

  const body = (
    <>
      {today === null ? null : (
        <div className="grid max-w-4xl gap-6">
          <div className="grid gap-1.5">
            <p className={caption}>{t("meetingListDemo")}</p>
            <MeetingListDemo
              meetings={compact ? meetings.slice(0, 2) : meetings}
              today={today}
              selectedId={selected?.id ?? ""}
              onSelect={setSelectedId}
            />
          </div>
          {selected ? (
            <div className="grid gap-1.5">
              <p className={caption}>{t("meetingDetailDemo")}</p>
              <MeetingDetail meeting={selected} onCreateActionItem={createActionItem} />
            </div>
          ) : null}
          {compact ? null : (
            <>
              <div className="grid gap-1.5">
                <p className={caption}>{t("meetingFormDemo")}</p>
                <MeetingFormDemo today={today} />
              </div>
              <MeetingAttendeesCard members={DEMO_PEOPLE} selectedIds={demoAttendees} onChange={setDemoAttendees} className="max-w-xs" />
              <MeetingAttachmentsDemo />
            </>
          )}
        </div>
      )}
    </>
  );
  return bare ? (
    body
  ) : (
    <Section title={t("sectionMeetings")} nav={t("sectionMeetingsNav")} group="home">
      {body}
    </Section>
  );
}
