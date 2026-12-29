"use client";

import { Info, TriangleAlert, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { adminCreateAnnouncementAction, adminSetAnnouncementActiveAction } from "@/app/actions/admin";
import { type AnnouncementKind, announcementToneClass } from "@/components/system/announcement-tone";
import { Button } from "@/components/ui/button";
import { DateTimePicker, type DateTimeValue } from "@/components/ui/date-time-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { combineDateTime, parseTime } from "@/lib/date-time-input";
import { toSingleLine } from "@/lib/single-line";
import { cn } from "@/lib/utils";
import { useAdminAction } from "../use-admin-action";

type Status = "live" | "waiting" | "off" | "ended";
type Row = { id: string; message: string; kind: AnnouncementKind; status: Status; createdAt: string; endsAt: string | null };

const KINDS = [
  { value: "info", icon: Info, hint: "kindInfoHint" },
  { value: "warning", icon: TriangleAlert, hint: "kindWarningHint" },
  { value: "maintenance", icon: Wrench, hint: "kindMaintenanceHint" },
] as const;

const HOUR = 3_600_000;
/** How long the banner stays up. `custom` reveals a date and time field. */
const DURATIONS = [
  { value: "none", label: "durationNone", ms: null },
  { value: "hour", label: "durationHour", ms: HOUR },
  { value: "day", label: "durationDay", ms: 24 * HOUR },
  { value: "week", label: "durationWeek", ms: 7 * 24 * HOUR },
  { value: "custom", label: "durationCustom", ms: null },
] as const;
type Duration = (typeof DURATIONS)[number]["value"];

const CHOICE =
  "cursor-pointer border border-border-strong bg-card has-checked:border-primary has-checked:bg-primary-subtle has-checked:text-primary-strong has-focus-visible:ring-2 has-focus-visible:ring-ring/30 has-disabled:opacity-60";

const STATUS = {
  live: { tone: "done", label: "statusLive" },
  waiting: { tone: "progress", label: "statusWaiting" },
  off: { tone: "neutral", label: "inactive" },
  ended: { tone: "neutral", label: "statusEnded" },
} as const;

const MAX_LENGTH = 500;
const NO_END: DateTimeValue = { date: undefined, time: "" };
const START_MODES = ["now", "custom"] as const;
type StartMode = (typeof START_MODES)[number];
const KIND_TONE: Record<AnnouncementKind, "progress" | "danger" | "neutral"> = {
  info: "progress",
  warning: "danger",
  maintenance: "neutral",
};

export function AdminAnnouncementsClient({ announcements }: { announcements: Row[] }) {
  const t = useTranslations("admin");
  const te = useTranslations("enums");
  const [message, setMessage] = useState("");
  const [kind, setKind] = useState<AnnouncementKind>("info");
  const { run, pending } = useAdminAction();
  const trimmed = message.trim();
  const [duration, setDuration] = useState<Duration>("none");
  const [startMode, setStartMode] = useState<StartMode>("now");
  const [starts, setStarts] = useState<DateTimeValue>(NO_END);
  const [ends, setEnds] = useState<DateTimeValue>(NO_END);
  const [endsError, setEndsError] = useState<"incomplete" | "past" | null>(null);
  const live = announcements.filter((row) => row.status === "live");
  const kindLabel = (value: AnnouncementKind) =>
    value === "info"
      ? te("announcementKind.info")
      : value === "warning"
        ? te("announcementKind.warning")
        : te("announcementKind.maintenance");
  const toggle = (row: Row, active: boolean) =>
    run(() => adminSetAnnouncementActiveAction({ id: row.id, active }), active ? t("announcementActivated") : t("announcementDeactivated"));

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="live-heading" className="flex flex-col gap-2">
        <h2 id="live-heading" className="text-lg font-semibold">
          {t("liveNow")}
        </h2>
        {live.length > 0 ? (
          live.map((row) => (
            <div key={row.id} className={cn("flex flex-wrap items-center gap-3 rounded-lg px-4 py-3", announcementToneClass(row.kind))}>
              <div className="min-w-0 flex-1 basis-60">
                <p className="break-words">{row.message}</p>
                <p className="text-xs">{row.endsAt ? t("until", { date: row.endsAt }) : t("noEndTime")}</p>
              </div>
              <Button size="sm" variant="secondary" disabled={pending} onClick={() => toggle(row, false)}>
                {t("takeDown")}
              </Button>
            </div>
          ))
        ) : (
          <p className="rounded-lg border border-border bg-card p-3 text-muted-foreground">{t("nothingLive")}</p>
        )}
      </section>

      <form
        className="grid gap-5 rounded-lg border border-border bg-card p-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_420px]"
        onSubmit={(event) => {
          event.preventDefault();
          if (!trimmed) return;
          const ms = DURATIONS.find((option) => option.value === duration)?.ms;
          const end = duration === "custom" ? combineDateTime(ends.date, ends.time) : ms ? new Date(Date.now() + ms) : null;
          const start = startMode === "custom" ? combineDateTime(starts.date, starts.time) : null;
          if (startMode === "custom" && !start) {
            setEndsError("incomplete");
            return;
          }
          if (start && start.getTime() <= Date.now()) {
            setEndsError("past");
            return;
          }
          if (duration === "custom" && !end) {
            setEndsError("incomplete");
            return;
          }
          if (end && end.getTime() <= Date.now()) {
            setEndsError("past");
            return;
          }
          if (start && end && end <= start) {
            setEndsError("past");
            return;
          }
          run(
            () =>
              adminCreateAnnouncementAction({
                message: trimmed,
                kind,
                startsAt: start?.toISOString() ?? null,
                endsAt: end?.toISOString() ?? null,
              }),
            t("announcementPublished"),
            () => {
              setMessage("");
              setStartMode("now");
              setStarts(NO_END);
              setDuration("none");
              setEnds(NO_END);
              setEndsError(null);
            },
            (error) => {
              // The server checks the end time again, against its own clock.
              if (error.fields?.endsAt) setEndsError("past");
            },
          );
        }}
      >
        <div className="flex min-w-0 flex-col gap-4">
          <fieldset disabled={pending} className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-1.5 text-xs font-medium">{t("style")}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {KINDS.map((option) => (
                <label key={option.value} className={cn("flex flex-col gap-0.5 rounded-lg p-2.5", CHOICE)}>
                  <input
                    type="radio"
                    name="announcement-kind"
                    className="sr-only"
                    checked={kind === option.value}
                    onChange={() => setKind(option.value)}
                  />
                  <span className="flex items-center gap-1.5 font-medium">
                    <option.icon aria-hidden="true" className="size-4 shrink-0" />
                    {kindLabel(option.value)}
                  </span>
                  <span className="text-xs text-muted-foreground">{t(option.hint)}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcement-message" className="text-xs font-medium">
              {t("announcementMessage")}
            </Label>
            <Textarea
              id="announcement-message"
              rows={3}
              aria-describedby="announcement-count"
              value={message}
              disabled={pending}
              maxLength={MAX_LENGTH}
              onChange={(event) => setMessage(toSingleLine(event.target.value))}
              onKeyDown={(event) => {
                // Enter that confirms an IME conversion (Japanese input) must still reach the field.
                if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault();
              }}
              placeholder={t("announcementPlaceholder")}
            />
            <p id="announcement-count" className="text-right text-xs text-muted-foreground tabular-nums">
              {message.length}/{MAX_LENGTH}
            </p>
          </div>

          <fieldset disabled={pending} className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-1.5 text-xs font-medium">{t("showFrom")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {START_MODES.map((option) => (
                <label key={option} className={cn("rounded-full px-3 py-1 text-xs", CHOICE)}>
                  <input
                    type="radio"
                    name="announcement-start"
                    className="sr-only"
                    checked={startMode === option}
                    onChange={() => {
                      setStartMode(option);
                      setEndsError(null);
                    }}
                  />
                  {t(option === "now" ? "startNow" : "startLater")}
                </label>
              ))}
            </div>
            {startMode === "custom" ? (
              <div className="mt-2 flex max-w-64 flex-col gap-1.5">
                <DateTimePicker
                  value={starts}
                  min={new Date()}
                  disabled={pending}
                  dateInvalid={endsError === "past" || (endsError === "incomplete" && !starts.date)}
                  timeInvalid={endsError === "past" || (endsError === "incomplete" && !parseTime(starts.time))}
                  describedBy="announcement-starts-hint"
                  onChange={(value) => {
                    setStarts(value);
                    setEndsError(null);
                  }}
                />
                <p id="announcement-starts-hint" className="text-xs text-muted-foreground">
                  {t("endsHint")}
                </p>
              </div>
            ) : null}
          </fieldset>

          <fieldset disabled={pending} className="m-0 min-w-0 border-0 p-0">
            <legend className="mb-1.5 text-xs font-medium">{t("showUntil")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {DURATIONS.map((option) => (
                <label key={option.value} className={cn("rounded-full px-3 py-1 text-xs", CHOICE)}>
                  <input
                    type="radio"
                    name="announcement-duration"
                    className="sr-only"
                    checked={duration === option.value}
                    onChange={() => {
                      setDuration(option.value);
                      setEndsError(null);
                    }}
                  />
                  {t(option.label)}
                </label>
              ))}
            </div>
            {duration === "custom" ? (
              <div className="mt-2 flex max-w-64 flex-col gap-1.5">
                <DateTimePicker
                  value={ends}
                  min={new Date()}
                  disabled={pending}
                  dateInvalid={endsError === "past" || (endsError === "incomplete" && !ends.date)}
                  timeInvalid={endsError === "past" || (endsError === "incomplete" && !parseTime(ends.time))}
                  describedBy="announcement-ends-hint"
                  onChange={(value) => {
                    setEnds(value);
                    setEndsError(null);
                  }}
                />
                <p
                  id="announcement-ends-hint"
                  role={endsError ? "alert" : undefined}
                  className={cn("text-xs", endsError ? "text-destructive" : "text-muted-foreground")}
                >
                  {endsError === "past" ? t("endsInPast") : endsError === "incomplete" ? t("endsIncomplete") : t("endsHint")}
                </p>
              </div>
            ) : null}
          </fieldset>
        </div>

        <div className="flex min-w-0 flex-col gap-2 border-border max-lg:border-t max-lg:pt-4 lg:border-l lg:pl-5">
          <span className="text-xs font-medium">{t("preview")}</span>
          <div aria-hidden="true" className="overflow-hidden rounded-lg border border-border bg-background">
            <div className={cn("px-4 py-2 text-center text-sm break-words", announcementToneClass(kind))}>
              {trimmed || t("previewEmpty")}
            </div>
            <div className="flex flex-col gap-2 p-3">
              <div className="h-2 w-2/5 rounded-full bg-muted" />
              <div className="h-2 w-4/5 rounded-full bg-muted" />
              <div className="h-2 w-3/5 rounded-full bg-muted" />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">{t("announcementNote")}</p>
          <Button type="submit" className="mt-1 w-full" disabled={pending || !trimmed}>
            {t("publishAnnouncement")}
          </Button>
        </div>
      </form>

      <section aria-labelledby="history-heading" className="flex flex-col gap-2">
        <h2 id="history-heading" className="text-lg font-semibold">
          {t("history")}
        </h2>
        {announcements.length === 0 ? (
          <EmptyState title={t("noAnnouncements")} />
        ) : (
          <div className="rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-3">{t("message")}</TableHead>
                  <TableHead>{t("style")}</TableHead>
                  <TableHead>{t("announcementStatus")}</TableHead>
                  <TableHead className="max-lg:hidden">{t("published")}</TableHead>
                  <TableHead className="pr-3 text-right">
                    <span className="sr-only">{t("actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {announcements.map((row) => (
                  <TableRow key={row.id} className="h-12">
                    <TableCell className="max-w-0 min-w-52 pl-3 whitespace-normal">
                      <p className="line-clamp-2 text-sm">{row.message}</p>
                      {row.endsAt ? <p className="text-xs text-muted-foreground">{t("until", { date: row.endsAt })}</p> : null}
                    </TableCell>
                    <TableCell>
                      <Lozenge tone={KIND_TONE[row.kind]}>{kindLabel(row.kind)}</Lozenge>
                    </TableCell>
                    <TableCell>
                      <Lozenge tone={STATUS[row.status].tone}>{t(STATUS[row.status].label)}</Lozenge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-lg:hidden">{row.createdAt}</TableCell>
                    <TableCell className="pr-3">
                      <div className="flex justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={pending}
                          onClick={() => {
                            setMessage(toSingleLine(row.message));
                            setKind(row.kind);
                            document.getElementById("announcement-message")?.focus();
                          }}
                        >
                          {t("reuse")}
                        </Button>
                        {row.status === "ended" ? null : (
                          <Button size="sm" variant="secondary" disabled={pending} onClick={() => toggle(row, row.status === "off")}>
                            {row.status === "off" ? t("activateAnnouncement") : t("deactivateAnnouncement")}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
