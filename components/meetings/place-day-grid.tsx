import Link from "next/link";
import { useTranslations } from "next-intl";
import { layoutDayBlocks, visibleEnd } from "@/lib/calendar/week-layout";

export type DayColumn = {
  id: string;
  name: string;
  archived?: boolean;
  blocks: { id: string; title: string; startMinute: number; endMinute: number }[];
  /** Meetings without a time, listed above the grid. */
  allDay?: { id: string; title: string }[];
};

const HOUR_PX = 48;
/** The hours always shown; the grid grows to take in earlier or later bookings. */
const FIRST_HOUR = 8;
const LAST_HOUR = 19;

const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/**
 * A day with one column per place or person. A place holds one meeting at a time; a person's
 * overlapping meetings sit side by side.
 */
export function PlaceDayGrid({ columns, meetingsHref }: { columns: DayColumn[]; meetingsHref: string }) {
  const t = useTranslations("meetings");
  const blocks = columns.flatMap((column) => column.blocks);
  const from = Math.min(FIRST_HOUR, ...blocks.map((block) => Math.floor(block.startMinute / 60)));
  const to = Math.max(LAST_HOUR, ...blocks.map((block) => Math.ceil(visibleEnd(block) / 60)));
  const hours = Array.from({ length: to - from }, (_, index) => from + index);
  const toPx = (minute: number) => ((minute - from * 60) / 60) * HOUR_PX;
  // Every column keeps the same strip height, so the hour lines stay level.
  const allDayRows = Math.max(0, ...columns.map((column) => column.allDay?.length ?? 0));
  const stripStyle = { height: allDayRows * 20 };

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card" data-slot="place-day-grid">
      <div className="flex min-w-fit">
        <div className="w-14 shrink-0" aria-hidden="true">
          <div className="h-9 border-b border-border" />
          {allDayRows > 0 ? <div className="border-b border-border" style={stripStyle} /> : null}
          {hours.map((hour) => (
            <div key={hour} className="pr-1 text-right text-[11px] text-muted-foreground" style={{ height: HOUR_PX }}>
              {clock(hour * 60)}
            </div>
          ))}
        </div>
        {columns.map((column) => (
          <section key={column.id} aria-label={column.name} className="min-w-36 flex-1 border-l border-border">
            <h2 className="flex h-9 items-center justify-center truncate border-b border-border px-2 text-xs font-semibold">
              {column.archived ? t("archivedPlace", { name: column.name }) : column.name}
            </h2>
            {allDayRows > 0 ? (
              <div className="overflow-hidden border-b border-border px-1 text-xs" style={stripStyle}>
                {column.allDay?.map((meeting) => (
                  <Link
                    key={meeting.id}
                    href={`${meetingsHref}/${meeting.id}`}
                    className="block h-5 truncate text-primary-strong underline"
                  >
                    {meeting.title}
                  </Link>
                ))}
              </div>
            ) : null}
            <div className="relative" style={{ height: hours.length * HOUR_PX }}>
              {hours.map((hour) => (
                <div key={hour} className="border-b border-border/60" style={{ height: HOUR_PX }} aria-hidden="true" />
              ))}
              {layoutDayBlocks(column.blocks).map(({ item: block, column: lane, columns: lanes }) => (
                <Link
                  key={block.id}
                  href={`${meetingsHref}/${block.id}`}
                  className="absolute overflow-hidden rounded-md border border-primary/40 bg-primary-subtle px-1 text-xs text-primary-strong outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  style={{
                    top: toPx(block.startMinute),
                    height: toPx(visibleEnd(block)) - toPx(block.startMinute),
                    left: `calc(${(lane / lanes) * 100}% + 4px)`,
                    width: `calc(${100 / lanes}% - 8px)`,
                  }}
                >
                  <span className="block truncate font-medium">{block.title}</span>
                  <span className="block truncate">
                    {clock(block.startMinute)} – {clock(block.endMinute)}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
