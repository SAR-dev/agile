"use client";

import { BellRing, CalendarClock, Zap } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { CapacityMeter } from "@/components/board/capacity-meter";
import { PersonProfile } from "@/components/people/person-profile";
import { LABEL_COLORS, LabelChip, type LabelColor, LabelColorPicker } from "@/components/tickets/label-color-picker";
import { type Watcher, WatcherList } from "@/components/tickets/watcher-list";
import { EventLog } from "@/components/ui/event-log";
import { OptionCard, OptionCardGrid } from "@/components/ui/option-card";
import { PerItemResults } from "@/components/ui/per-item-results";
import { ResultCount } from "@/components/ui/result-count";
import { type RowTone, RowToneLegend, rowToneClass } from "@/components/ui/row-tone";
import { ScheduleInput } from "@/components/ui/schedule-input";
import { SecretReveal } from "@/components/ui/secret-reveal";
import { SnoozeMenu } from "@/components/ui/snooze-menu";
import type { ScheduleValue } from "@/lib/schedule";
import { DisclosureKitDemo } from "./disclosure-demos";
import { Section } from "./section";

const WATCHER_PEOPLE = [
  { id: "u-ana", name: "Ana Novak" },
  { id: "u-rafi", name: "Rafi Sayed" },
  { id: "u-kenji", name: "Kenji Tanaka" },
  { id: "u-mira", name: "Mira Patel" },
  { id: "u-jo", name: "Jo Lee" },
  { id: "u-sam", name: "Sam Ito" },
];

const PROFILE = {
  id: "u-ana",
  name: "Ana Novak",
  email: "ana@example.test",
  jobTitle: "Product designer",
  bio: "Works on onboarding and the design system.",
  team: "Design",
  location: "Tokyo",
  skills: ["Figma", "Research", "Prototyping"],
  links: ["https://example.test/ana"],
};

/** Miscellaneous shared UI: secrets/logs/counts, watchers/labels, options/schedule/capacity, row tones, results/snooze. */
export default function MiscShowcase() {
  const t = useTranslations("sharedUi");
  const [labelColor, setLabelColor] = React.useState<LabelColor>("teal");
  const [schedule, setSchedule] = React.useState<ScheduleValue>(() => ({
    cadence: "weekly",
    weekdays: [1, 3, 5],
    monthDay: 1,
    startDate: new Date().toISOString().slice(0, 10),
  }));
  const [watchers, setWatchers] = React.useState<Watcher[]>([
    { id: "u-ana", name: "Ana Novak", reason: "reporter" },
    { id: "u-rafi", name: "Rafi Sayed", reason: "assignee" },
    { id: "u-kenji", name: "Kenji Tanaka", reason: "mentioned", expiryLabel: "Fri" },
    { id: "u-mira", name: "Mira Patel", reason: "commenter" },
    { id: "u-jo", name: "Jo Lee", reason: "manual" },
  ]);
  const [selectedRecipe, setSelectedRecipe] = React.useState("assign");

  const tones: RowTone[] = ["overdue", "due-soon", "unassigned", "blocked"];

  return (
    <>
      <Section title={t("showcase.secretLogCounts")} nav={t("showcase.secretLogCountsNav")} group="settings">
        <div className="grid grid-cols-1 max-w-xl gap-4">
          <SecretReveal
            value="whsec_demo_9f8e7d6c5b4a39281706fedcba987654"
            title={t("samples.longSecretTitle")}
            onRotate={() => undefined}
          />
          <SecretReveal value="whsec_demo_short" rotateDisabled disabled />
          <EventLog
            items={[
              {
                id: "e1",
                title: t("samples.eventCreated"),
                statusLabel: t("samples.delivered"),
                tone: "success",
                time: "2m",
                detail: t("samples.eventDetail"),
                canRetry: false,
              },
              {
                id: "e2",
                title: t("samples.longEventTitle"),
                statusLabel: t("samples.retrying"),
                tone: "warning",
                time: "9m",
                detail: t("samples.eventDetail"),
                canRetry: true,
              },
              { id: "e3", title: t("samples.eventFailed"), statusLabel: t("samples.failed"), tone: "error", time: "1h" },
            ]}
            onRetry={() => undefined}
          />
          <EventLog items={[]} />
          <EventLog loading />
          <EventLog error={t("eventLog.error")} onRetryAll={() => undefined} />
          <ResultCount shown={50} total={200} onLoadMore={() => undefined} />
          <ResultCount shown={200} total={200} loading={false} />
        </div>
      </Section>

      <Section title={t("showcase.disclosureKit")} group="misc">
        <DisclosureKitDemo />
      </Section>

      <Section title={t("showcase.watchersLabels")} group="misc">
        <div className="grid grid-cols-1 max-w-xl gap-4">
          <div className="rounded-lg border border-border">
            <WatcherList
              people={WATCHER_PEOPLE}
              watchers={watchers}
              onToggle={(id, watching) =>
                setWatchers((current) =>
                  watching
                    ? [...current, ...WATCHER_PEOPLE.filter((person) => person.id === id)]
                    : current.filter((watcher) => watcher.id !== id),
                )
              }
            />
          </div>
          <div className="rounded-lg border border-border">
            <WatcherList people={WATCHER_PEOPLE.slice(0, 2)} watchers={watchers.slice(0, 1)} busy onToggle={() => undefined} />
          </div>
          <div className="flex flex-col gap-3">
            <LabelColorPicker value={labelColor} onChange={setLabelColor} id="showcase-label-color" />
            <div className="flex flex-wrap items-center gap-1.5">
              <LabelChip label={t("samples.labelBug")} color={labelColor} />
              {LABEL_COLORS.map((color) => (
                <LabelChip key={color} label={t(`labelColor.${color}`)} color={color} />
              ))}
            </div>
            <LabelColorPicker value="red" disabled id="showcase-label-color-disabled" />
          </div>
        </div>
      </Section>

      <Section title={t("showcase.personProfile")} group="misc">
        <PersonProfile person={PROFILE} localTime="Mon 12:00 PM" timezone="Asia/Tokyo" editHref="/account/profile" />
        <PersonProfile
          person={{ id: "u-jo", name: "Jo Lee", email: "jo@example.test", skills: [], links: [], deactivated: true }}
          localTime="Mon 3:00 AM"
          timezone="Europe/London"
        />
      </Section>

      <Section title={t("showcase.optionsScheduleCapacity")} nav={t("showcase.optionsScheduleCapacityNav")} group="misc">
        <div className="grid grid-cols-1 max-w-2xl gap-4">
          <OptionCardGrid>
            <OptionCard
              title={t("samples.recipeOne")}
              description={t("samples.recipeOneDesc")}
              icon={Zap}
              selected={selectedRecipe === "assign"}
              onUse={() => setSelectedRecipe("assign")}
            />
            <OptionCard
              title={t("samples.recipeTwo")}
              description={t("samples.recipeTwoDesc")}
              icon={BellRing}
              selected={selectedRecipe === "nudge"}
              onUse={() => setSelectedRecipe("nudge")}
            />
            <OptionCard title={t("samples.recipeThree")} description={t("samples.recipeThreeDesc")} icon={CalendarClock} disabled />
            <OptionCard title={t("samples.capture")} description={t("samples.captureDesc")} icon={Zap} />
          </OptionCardGrid>
          <ScheduleInput value={schedule} onChange={setSchedule} />
          <ScheduleInput value={{ cadence: "monthly", weekdays: [], monthDay: 31, startDate: "" }} disabled />
          <div className="grid gap-3 sm:grid-cols-2">
            <CapacityMeter committed={18} velocity={24} />
            <CapacityMeter committed={31} velocity={24} />
          </div>
          <CapacityMeter committed={5} velocity={0} />
        </div>
      </Section>

      <Section title={t("showcase.headingRowTone")} group="misc">
        <div className="flex max-w-xl flex-col gap-4">
          <RowToneLegend />
          <ul className="flex flex-col overflow-hidden rounded-lg border border-border">
            {tones.map((tone) => (
              <li key={tone} className={`flex h-8 items-center gap-2 px-3 text-sm ${rowToneClass(tone)}`}>
                <span className="min-w-0 flex-1 truncate">{t("samples.ticketTwo")}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{tone}</span>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      <Section title={t("showcase.resultsSnooze")} group="misc">
        <div className="grid grid-cols-1 max-w-xl gap-4">
          <PerItemResults
            results={[
              { id: "r1", label: "ENG-1", status: "success" },
              { id: "r2", label: t("samples.ticketOne"), status: "failed", message: t("samples.eventDetail") },
              { id: "r3", label: t("samples.ticketThree"), status: "skipped" },
            ]}
            onRetryFailed={() => undefined}
          />
          <PerItemResults results={[]} />
          <PerItemResults loading />
          <div className="flex items-center gap-2">
            <SnoozeMenu onSnooze={() => undefined} />
            <SnoozeMenu iconOnly disabled onSnooze={() => undefined} />
          </div>
        </div>
      </Section>
    </>
  );
}
