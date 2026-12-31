"use client";

import * as React from "react";
import { Tooltip } from "@/components/ui/tooltip";
import { formatDateTime } from "@/lib/format/date";

const STEPS = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
] as const;

function timeAgo(iso: string, locale: string, now: number): string {
  const seconds = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  const [unit, size] = STEPS.find(([, length]) => seconds >= length) ?? (["second", 1] as const);
  // Under a minute reads as "now".
  return new Intl.RelativeTimeFormat(locale, { numeric: unit === "second" ? "auto" : "always" }).format(
    unit === "second" ? 0 : -Math.floor(seconds / size),
    unit,
  );
}

/** How long ago a message was sent, kept current each minute. The exact time is the tooltip. */
export function MessageTime({ value, locale }: { value: string; locale: string }) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <time dateTime={value} title={formatDateTime(value, locale, timeZone)} className="text-[11px] text-muted-foreground">
      {timeAgo(value, locale, now)}
    </time>
  );
}

/** A message's avatar; the sender's name shows on hover or keyboard focus. */
export function MessageAvatar({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <Tooltip label={name} side="top">
      <button type="button" aria-label={name} className="flex size-7 shrink-0 cursor-default rounded-full">
        {children}
      </button>
    </Tooltip>
  );
}
