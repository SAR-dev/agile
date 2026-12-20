import { formatDate } from "@/lib/format/date";

const DAY = 86_400_000;

/** "2h ago" style text for the last 7 days, a short date after that. One format for every comment surface. */
export function formatCommentTime(value: string | null | undefined, locale: string, now = Date.now()): string {
  if (!value) return "—";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "—";
  const diff = time - now;
  const age = Math.abs(diff);
  if (age >= 7 * DAY) return formatDate(value, locale);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "narrow" });
  if (age < 60_000) return rtf.format(0, "second");
  if (age < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (age < DAY) return rtf.format(Math.round(diff / 3_600_000), "hour");
  return rtf.format(Math.round(diff / DAY), "day");
}
