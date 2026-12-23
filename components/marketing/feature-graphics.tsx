"use client";

import {
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  ChevronRight,
  ChevronsUpDown,
  Clock,
  Eye,
  GripVertical,
  Hash,
  Link as LinkIcon,
  MessageSquare,
  Minus,
  MousePointer2,
  Paperclip,
  Pencil,
  Plus,
  Search,
} from "lucide-react";
import { motion } from "motion/react";
import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { UserAvatar } from "@/components/ui/avatar";
import { IssueKey, type IssueType, TypeDot } from "@/components/ui/issue-meta";
import { Kbd } from "@/components/ui/kbd";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import { useStory } from "./motion";
import { SPRINT } from "./sample-sprint";

/**
 * Decorative graphics for the Features section (bento cards and chips).
 * They are small sketches of the real product built from Warm Paper tokens and
 * existing components. The copy around them carries the meaning, so every graphic
 * is `aria-hidden`. Bento cards play once through `useStory`; chips are still.
 */

type SampleKey =
  | "reviewInvite"
  | "exportReport"
  | "dragBacklog"
  | "retryUploads"
  | "codeInput"
  | "connectSmtp"
  | "handbook"
  | "onboarding"
  | "setupGuide"
  | "releases"
  | "uploadLimits"
  | "darkLinks"
  | "searchRank"
  | "searchQuery";

const FRAME = "relative overflow-hidden rounded-lg border border-border bg-muted p-3 md:min-h-48";
const CURSOR = "absolute z-20 size-4 fill-foreground text-card";
const CHIP_FRAME = "flex h-14 items-center justify-center gap-2 rounded-md bg-muted px-3";

type MiniCardData = { number: number; titleKey: SampleKey; type: IssueType; assignee: string };

function MiniCard({ card, className, style }: { card: MiniCardData; className?: string; style?: CSSProperties }) {
  const t = useTranslations("landing");
  return (
    <div style={style} className={cn("flex flex-col gap-1.5 rounded-lg border border-border bg-card p-2.5", className)}>
      <p className="line-clamp-1 text-xs font-medium">{t(`sample.${card.titleKey}`)}</p>
      <div className="flex items-center gap-1.5">
        <TypeDot type={card.type} />
        <IssueKey projectKey="DEMO" number={card.number} />
        <span className="ml-auto">
          <UserAvatar name={card.assignee} />
        </span>
      </div>
    </div>
  );
}

/** A dashed outline with the same size as `card`: the empty slot a dragged card leaves or lands in. */
function Slot({ card }: { card: MiniCardData }) {
  return <MiniCard card={card} className="border-dashed bg-transparent [&>*]:invisible" />;
}

const MOVING_CARD: MiniCardData = { number: 15, titleKey: "exportReport" as const, type: "story", assignee: "Sam Lee" };

const BOARD_COLUMNS: { status: "todo" | "in_progress" | "done"; bar: string; cards: MiniCardData[] }[] = [
  {
    status: "todo",
    bar: "border-status-todo-bar",
    cards: [{ number: 12, titleKey: "reviewInvite" as const, type: "task", assignee: "Aiko Tanaka" }],
  },
  {
    status: "in_progress",
    bar: "border-status-progress-bar",
    cards: [{ number: 8, titleKey: "dragBacklog" as const, type: "story", assignee: "Priya Nair" }],
  },
  {
    status: "done",
    bar: "border-status-done-bar",
    cards: [{ number: 4, titleKey: "connectSmtp" as const, type: "task", assignee: "Sam Lee" }],
  },
];

/** A card is picked up in To do, dragged to In progress and dropped. */
export function BoardGraphic() {
  const te = useTranslations("enums");
  const { ref, step, run } = useStory(3, 650);
  const at = step < 2 ? "todo" : "in_progress";
  const lifted = step === 1 || step === 2;
  return (
    <div ref={ref} aria-hidden="true" className={FRAME}>
      <div className="grid h-full grid-cols-2 gap-2 sm:grid-cols-3">
        {BOARD_COLUMNS.map((col) => (
          <div
            key={col.status}
            className={cn("min-w-0 flex-col gap-2 border-t-[3px] pt-1.5", col.status === "done" ? "hidden sm:flex" : "flex", col.bar)}
          >
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="font-semibold">{te(`issueStatus.${col.status}`)}</span>
            </div>
            {col.cards.map((card) => (
              <MiniCard key={card.number} card={card} />
            ))}
            {col.status === at ? (
              <motion.div key={run} layoutId={`mini-${run}`} className="relative z-10" transition={{ duration: 0.55 }}>
                <motion.div animate={{ rotate: lifted ? -4 : 0, scale: lifted ? 1.06 : 1 }}>
                  <MiniCard card={MOVING_CARD} className={cn("border-primary/40", lifted ? "shadow-lg" : "shadow-sm")} />
                </motion.div>
                <MousePointer2 className={cn(CURSOR, "right-3 -bottom-2", !lifted && "opacity-0")} />
              </motion.div>
            ) : col.status !== "done" ? (
              <Slot card={MOVING_CARD} />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

const SPRINT_ROWS: { titleKey: SampleKey; points: number; type: IssueType }[] = [
  { titleKey: "dragBacklog" as const, points: 5, type: "story" },
  { titleKey: "retryUploads" as const, points: 2, type: "bug" },
  { titleKey: "codeInput" as const, points: 3, type: "story" },
];

/** The last backlog row is picked up by its grip and dragged to the top. */
export function SprintGraphic() {
  const t = useTranslations("landing");
  const { ref, step, run } = useStory(3, 650);
  const lifted = step === 1 || step === 2;
  const rows = step < 2 ? SPRINT_ROWS : [...SPRINT_ROWS.slice(-1), ...SPRINT_ROWS.slice(0, -1)];
  return (
    <div ref={ref} aria-hidden="true" className={cn(FRAME, "flex flex-col gap-3")}>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold">{t("preview.sprintName", { number: 4 })}</span>
          <span className="text-muted-foreground">{t("plan.points", SPRINT)}</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-border">
          <div className="h-full rounded-full bg-primary" style={{ width: `${(SPRINT.done / SPRINT.total) * 100}%` }} />
        </div>
      </div>
      <div key={run} className="flex flex-col gap-1.5">
        {rows.map((row) => {
          const picked = row === SPRINT_ROWS.at(-1);
          return (
            <motion.div
              layout="position"
              animate={{ x: picked && lifted ? 8 : 0 }}
              key={row.titleKey}
              className={cn(
                "relative flex items-center gap-1.5 rounded-md border border-border bg-card px-2 py-1.5",
                picked && step > 0 && "z-10 border-primary/40 shadow-sm",
                picked && lifted && "shadow-lg",
              )}
            >
              <GripVertical className={cn("size-3.5 shrink-0 text-muted-foreground", picked && lifted && "text-primary")} />
              {picked && lifted ? <MousePointer2 className={cn(CURSOR, "-bottom-2 left-3")} /> : null}
              <TypeDot type={row.type} />
              <span className="min-w-0 flex-1 truncate text-xs">{t(`sample.${row.titleKey}`)}</span>
              <Lozenge>{row.points}</Lozenge>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

/** Sprint burndown: the remaining work draws itself against the ideal line. */
export function BurndownGraphic() {
  const { ref, step } = useStory(4, 400);
  return (
    <div ref={ref} aria-hidden="true" className={FRAME}>
      <div className="relative h-full min-h-32">
        <svg aria-hidden="true" viewBox="0 0 200 100" preserveAspectRatio="none" className="absolute inset-0 size-full fill-none">
          <path d="M0 8 L200 92" className="stroke-muted-foreground/50" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 200 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full fill-none transition-[clip-path] duration-500"
          style={{ clipPath: `inset(0 ${100 - step * 25}% 0 0)` }}
        >
          <path
            d="M0 8 H40 V26 H75 V20 H110 V52 H150 V66 H200 V88"
            className="stroke-primary"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </div>
    </div>
  );
}

const TRIAGE_ROWS = [
  { titleKey: "retryUploads", type: "bug" },
  { titleKey: "darkLinks", type: "bug" },
  { titleKey: "searchRank", type: "story" },
] as const;

/** Incoming issues wait in a queue; a person accepts the first one. */
export function TriageGraphic() {
  const t = useTranslations("landing");
  const { ref, step } = useStory(2, 800);
  return (
    <div ref={ref} aria-hidden="true" className={cn(FRAME, "flex flex-col gap-1.5")}>
      {TRIAGE_ROWS.map(({ titleKey, type }, index) => (
        <div
          key={titleKey}
          className={cn(
            "flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2 transition-colors duration-500",
            index === 0 && step === 2 && "border-status-done-bar bg-status-done-bg",
          )}
        >
          <TypeDot type={type} />
          <span className="min-w-0 flex-1 truncate text-xs">{t(`sample.${titleKey}`)}</span>
          {index === 0 ? (
            <span
              className={cn(
                "shrink-0 rounded-md border border-border px-1.5 py-0.5 text-[11px] font-medium transition-colors",
                step === 1 && "border-primary bg-primary text-primary-foreground",
              )}
            >
              {t(step === 2 ? "triage.accepted" : "triage.accept")}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

const SEARCH_SHORTCUT = "⌘K";

const SEARCH_RESULTS: { titleKey: SampleKey; type?: IssueType }[] = [
  { titleKey: "connectSmtp", type: "task" },
  { titleKey: "setupGuide" },
  { titleKey: "retryUploads", type: "bug" },
  { titleKey: "uploadLimits" },
];

/** Command-palette sketch: each typed letter narrows the results, then the top one is selected. */
export function SearchGraphic() {
  const t = useTranslations("landing");
  const query = [...t("sample.searchQuery")];
  const { ref, step, run } = useStory(query.length + 1, 280);
  const typed = query.slice(0, step).join("");
  const results = SEARCH_RESULTS.map((result) => ({ ...result, title: t(`sample.${result.titleKey}`) })).filter((result) =>
    result.title.toLowerCase().includes(typed.toLowerCase()),
  );
  return (
    <div ref={ref} aria-hidden="true" className={cn(FRAME, "flex flex-col gap-2")}>
      <div className="flex h-8 items-center gap-2 rounded-md border border-primary/40 bg-card px-2.5">
        <Search className="size-3.5 shrink-0 text-primary" />
        <span className="flex min-w-0 items-center gap-px font-mono text-xs whitespace-nowrap">
          {typed}
          <span className="h-3.5 w-px shrink-0 bg-foreground" />
        </span>
        <Kbd className="ml-auto">{SEARCH_SHORTCUT}</Kbd>
      </div>
      <div key={run} className="flex h-35 flex-col gap-1">
        {results.map(({ titleKey, title, type }, index) => {
          const at = title.toLowerCase().indexOf(typed.toLowerCase());
          return (
            <motion.div
              layout="position"
              key={titleKey}
              className={cn(
                "flex h-8 items-center gap-2 rounded-md px-2.5 text-xs",
                index === 0 && step > query.length && "bg-primary-subtle",
              )}
            >
              {type ? <TypeDot type={type} /> : <BookOpen className="size-3.5 shrink-0 text-muted-foreground" />}
              <span className="min-w-0 truncate">
                {title.slice(0, at)}
                <span className="font-semibold text-primary-strong">{title.slice(at, at + typed.length)}</span>
                {title.slice(at + typed.length)}
              </span>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

const ISSUE_DETAIL_ICONS = [
  { key: "attachment", icon: Paperclip },
  { key: "comment", icon: MessageSquare },
  { key: "link", icon: LinkIcon },
  { key: "watcher", icon: Eye },
] as const;

/** Issue details: attachment, comment, link and watcher icons. */
export function IssuesChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      {ISSUE_DETAIL_ICONS.map(({ key, icon: Icon }) => (
        <span key={key} className="flex size-7 items-center justify-center rounded-md border border-border bg-card">
          <Icon className="size-3.5 text-muted-foreground" />
        </span>
      ))}
    </div>
  );
}

/** A bell with an unread badge next to two message lines. */
export function NotificationsChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      <span className="relative flex size-8 items-center justify-center rounded-md border border-border bg-card">
        <Bell className="size-4 text-muted-foreground" />
        <span className="absolute top-1 right-1 size-2 rounded-full bg-destructive" />
      </span>
      <span className="flex w-1/2 flex-col gap-1.5">
        <span className="h-1.5 w-full rounded-full bg-border" />
        <span className="h-1.5 w-2/3 rounded-full bg-border" />
      </span>
    </div>
  );
}

/** A custom status chain of pills, then a dashed add slot. */
export function ConfigureChipGraphic() {
  return (
    <div aria-hidden="true" className={cn(CHIP_FRAME, "gap-1")}>
      {["bg-status-todo-bar", "bg-status-progress-bar", "bg-status-done-bar"].map((bar) => (
        <span key={bar} className="flex items-center gap-1">
          <span className={cn("h-2 w-4 rounded-full sm:w-6", bar)} />
          <ChevronRight className="size-3 text-muted-foreground" />
        </span>
      ))}
      <span className="flex size-5 items-center justify-center rounded-full border border-dashed border-border-strong">
        <Plus className="size-3 text-muted-foreground" />
      </span>
    </div>
  );
}

/** A query pill: a search icon and two filter tokens. */
export function FiltersChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      <span className="flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1.5">
        <Search className="size-3.5 text-muted-foreground" />
        <span className="h-2 w-8 rounded-full bg-primary" />
        <span className="h-2 w-6 rounded-full bg-status-progress-bar" />
      </span>
    </div>
  );
}

const CALENDAR_CELLS = Array.from({ length: 14 }, (_, i) => i);
const CALENDAR_DUE = [3, 11];
const CALENDAR_MEETING = [8];

/** A two-week grid: due dates in the primary colour, a meeting in blue. */
export function CalendarChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      <div className="grid grid-cols-7 gap-1">
        {CALENDAR_CELLS.map((cell) => (
          <span
            key={cell}
            className={cn(
              "size-3 rounded-sm bg-border",
              CALENDAR_DUE.includes(cell) && "bg-primary",
              CALENDAR_MEETING.includes(cell) && "bg-status-progress-bar",
            )}
          />
        ))}
      </div>
    </div>
  );
}

const FIELD_KINDS = [
  { key: "number", icon: Hash },
  { key: "select", icon: ChevronsUpDown },
  { key: "checkbox", icon: Check },
] as const;

/** Three field kinds (number, select, checkbox), then a dashed add slot. */
export function FieldsChipGraphic() {
  return (
    <div aria-hidden="true" className={cn(CHIP_FRAME, "gap-1.5")}>
      {FIELD_KINDS.map(({ key, icon: Icon }) => (
        <span key={key} className="flex size-6 items-center justify-center rounded-md border border-border bg-card">
          <Icon className="size-3.5 text-muted-foreground" />
        </span>
      ))}
      <span className="flex size-6 items-center justify-center rounded-md border border-dashed border-border-strong">
        <Plus className="size-3 text-muted-foreground" />
      </span>
    </div>
  );
}

/** A clock next to three time entries of different lengths. */
export function WorklogsChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      <span className="flex size-8 items-center justify-center rounded-md border border-border bg-card">
        <Clock className="size-4 text-muted-foreground" />
      </span>
      <span className="flex w-1/2 flex-col gap-1">
        {["w-full", "w-2/3", "w-1/3"].map((width) => (
          <span key={width} className={cn("h-1.5 rounded-full bg-primary", width)} />
        ))}
      </span>
    </div>
  );
}

const BASELINE_DIFFS = [
  { key: "added", icon: Plus, tone: "bg-status-done-bg text-status-done-fg" },
  { key: "removed", icon: Minus, tone: "bg-danger-subtle text-danger-strong" },
  { key: "changed", icon: Pencil, tone: "bg-status-progress-bg text-status-progress-fg" },
] as const;

/** Added, removed and changed markers of a baseline diff. */
export function BaselinesChipGraphic() {
  return (
    <div aria-hidden="true" className={cn(CHIP_FRAME, "gap-1.5")}>
      {BASELINE_DIFFS.map(({ key, icon: Icon, tone }) => (
        <span key={key} className={cn("flex size-7 items-center justify-center rounded-md", tone)}>
          <Icon className="size-3.5" />
        </span>
      ))}
    </div>
  );
}

const _API_REQUEST = "GET /api/v1";

const _LANGUAGE_OPTIONS = ["EN", "日本語"] as const;
