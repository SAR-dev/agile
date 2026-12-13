"use client";

import {
  Bell,
  BookOpen,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  GripVertical,
  Link as LinkIcon,
  MessageSquare,
  Monitor,
  MousePointer2,
  Paperclip,
  Plus,
  Search,
  Smartphone,
  Sparkles,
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

const WIKI_TREE: { titleKey: SampleKey; depth: number; active?: boolean }[] = [
  { titleKey: "handbook" as const, depth: 0 },
  { titleKey: "onboarding" as const, depth: 1 },
  { titleKey: "setupGuide" as const, depth: 2, active: true },
  { titleKey: "releases" as const, depth: 1 },
];

const WIKI_DEPTH = ["ml-0", "ml-3", "ml-6"] as const;
const WIKI_VERSIONS = "v3 → v4";
const WIKI_OLD_VERSION = "v3";

const DIFF_LINE = "flex h-5 items-center gap-2 rounded px-1.5 transition-colors duration-500";

/** Page tree beside a page whose changed lines are highlighted where they sit: removed, added, new version. */
export function WikiGraphic() {
  const t = useTranslations("landing");
  const { ref, step } = useStory(3, 800);
  return (
    <div ref={ref} aria-hidden="true" className={cn(FRAME, "flex gap-3")}>
      <div className="relative flex w-[45%] shrink-0 flex-col gap-1 pt-0.5 sm:w-2/5">
        {WIKI_TREE.map((page) => (
          <div
            key={page.titleKey}
            className={cn(
              "relative z-10 flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs",
              WIKI_DEPTH[page.depth],
              page.active ? "bg-primary-subtle font-semibold text-primary-strong" : "text-muted-foreground",
            )}
          >
            <FileText className="size-3.5 shrink-0" />
            <span className="truncate">{t(`sample.${page.titleKey}`)}</span>
          </div>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-md border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-1/3 rounded-full bg-foreground/80" />
          <span className="ml-auto flex items-center gap-1.5 text-muted-foreground">
            <Clock className="size-3.5" />
            <Lozenge tone={step > 2 ? "done" : "neutral"}>{step > 2 ? WIKI_VERSIONS : WIKI_OLD_VERSION}</Lozenge>
          </span>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="mx-1.5 h-2 rounded-full bg-secondary" />
          <span className="mx-1.5 h-2 w-4/5 rounded-full bg-secondary" />
          <div className={cn(DIFF_LINE, step > 0 && "bg-danger-subtle")}>
            <span className={cn("block h-2 w-3/5 rounded-full", step > 0 ? "bg-danger-strong/40" : "bg-secondary")} />
          </div>
          <div className={cn(DIFF_LINE, step > 1 && "bg-status-done-bg")}>
            <span className={cn("h-2 w-4/5 rounded-full", step > 1 ? "bg-status-done-bar" : "bg-secondary")} />
            <MessageSquare className={cn("ml-auto size-3.5 shrink-0 text-status-done-fg", step < 3 && "opacity-0")} />
          </div>
          <span className="mx-1.5 h-2 w-2/3 rounded-full bg-secondary" />
        </div>
      </div>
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

/** Velocity bars. */
export function ReportsChipGraphic() {
  return (
    <div aria-hidden="true" className={cn(CHIP_FRAME, "items-end pt-2 pb-2")}>
      {[38, 52, 44, 66, 58, 80].map((height) => (
        <span key={height} className="w-4 rounded-t-sm bg-primary" style={{ height: `${height}%` }} />
      ))}
    </div>
  );
}

const API_REQUEST = "GET /api/v1";
const API_STATUS = "200";

/** An API call and its status. */
export function PlatformChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      <span className="font-mono text-[11px] whitespace-nowrap text-muted-foreground">{API_REQUEST}</span>
      <Lozenge tone="done">{API_STATUS}</Lozenge>
    </div>
  );
}

/** A sparkle beside draft lines. */
export function AiChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      <Sparkles className="size-4 shrink-0 text-primary" />
      <span className="flex w-1/2 flex-col gap-1.5">
        <span className="h-1.5 w-full rounded-full bg-border" />
        <span className="h-1.5 w-3/4 rounded-full bg-primary/30" />
      </span>
    </div>
  );
}

const LANGUAGE_OPTIONS = ["EN", "日本語"] as const;

/** A two-option language switch whose first option is highlighted. */
export function LanguagesChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      <span className="relative flex rounded-full border border-border bg-card p-0.5 text-[11px] font-medium">
        <span className="absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-primary-subtle" />
        {LANGUAGE_OPTIONS.map((label) => (
          <span key={label} className="relative z-10 flex-1 px-2.5 py-0.5 text-center whitespace-nowrap text-muted-foreground">
            {label}
          </span>
        ))}
      </span>
    </div>
  );
}

/** A desktop and a phone. */
export function InstallChipGraphic() {
  return (
    <div aria-hidden="true" className={CHIP_FRAME}>
      <Monitor className="size-6 text-muted-foreground" strokeWidth={1.5} />
      <Smartphone className="size-5 text-primary" strokeWidth={1.5} />
    </div>
  );
}
