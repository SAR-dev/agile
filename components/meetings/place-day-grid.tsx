import Link from "next/link";
import { useTranslations } from "next-intl";
import { visibleEnd } from "@/lib/calendar/week-layout";
import type { PlaceColumn } from "@/lib/places/availability";

const HOUR_PX = 48;
/** The hours always shown; the grid grows to take in earlier or later bookings. */
const FIRST_HOUR = 8;
const LAST_HOUR = 19;

const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** A day with one column per place. A place holds one meeting at a time, so blocks never sit side by side. */
export function PlaceDayGrid({ columns, meetingsHref }: { columns: PlaceColumn[]; meetingsHref: string }) {
  const t = useTranslations("meetings");
  const blocks = columns.flatMap((column) => column.blocks);
  const from = Math.min(FIRST_HOUR, ...blocks.map((block) => Math.floor(block.startMinute / 60)));
  const to = Math.max(LAST_HOUR, ...blocks.map((block) => Math.ceil(visibleEnd(block) / 60)));
  const hours = Array.from({ length: to - from }, (_, index) => from + index);
  const toPx = (minute: number) => ((minute - from * 60) / 60) * HOUR_PX;

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card" data-slot="place-day-grid">
      <div className="flex min-w-fit">
        <div className="w-14 shrink-0" aria-hidden="true">
          <div className="h-9 border-b border-border" />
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
            <div className="relative" style={{ height: hours.length * HOUR_PX }}>
              {hours.map((hour) => (
                <div key={hour} className="border-b border-border/60" style={{ height: HOUR_PX }} aria-hidden="true" />
              ))}
              {column.blocks.map((block) => (
                <Link
                  key={block.id}
                  href={`${meetingsHref}/${block.id}`}
                  className="absolute inset-x-1 overflow-hidden rounded-md border border-primary/40 bg-primary-subtle px-1 text-xs text-primary-strong outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  style={{ top: toPx(block.startMinute), height: toPx(visibleEnd(block)) - toPx(block.startMinute) }}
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
