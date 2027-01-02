import { CalendarDays, CircleX, GitMerge, GitPullRequest, GitPullRequestDraft, MessageSquareWarning } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type * as React from "react";
import { ChecklistProgressChip } from "@/components/tickets/checklist";
import { UserAvatar } from "@/components/ui/avatar";
import { Lozenge } from "@/components/ui/lozenge";
import { type Priority, PriorityIcon, TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import type { CardGitStatus } from "@/lib/devlinks/card-status";
import { cn } from "@/lib/utils";

type TicketCardProps = {
  projectKey: string;
  number: number;
  title: string;
  type: string;
  typeColor?: string;
  typeName?: string;
  priority: Priority;
  points?: number | null;
  epic?: string | null;
  assignee?: { id: string; name: string; avatarUrl?: string | null } | null;
  blocked?: boolean;
  /** Most urgent PR/MR status of the ticket. */
  gitStatus?: CardGitStatus | null;
  selected?: boolean;
  /** Wave 0 extension: checklist rollup chip (B11). */
  checklist?: { done: number; total: number };
  /** Wave 0 extension: pre-formatted due-date label for configurable card fields (B8). */
  dueLabel?: string;
  /** Wave 0 extension: row tone highlight (D8). */
  toneClassName?: string;
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  /** When set the card renders as a real link (plain click still calls onClick via preventDefault; modifier/middle clicks keep native new-tab behaviour). */
  href?: string;
  className?: string;
};

/** Plain primary click intercepted to open the sheet; anything else (⌘/Ctrl/Shift/Alt/middle) is left to the browser. */
export function isPlainPrimaryClick(event: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}

const GIT_STATE = {
  open: { Icon: GitPullRequest, tone: "text-primary-strong", label: "gitStatus.open" },
  draft: { Icon: GitPullRequestDraft, tone: "text-muted-foreground", label: "gitStatus.draft" },
  merged: { Icon: GitMerge, tone: "text-status-done-fg", label: "gitStatus.merged" },
} as const;

const GIT_ALERT = {
  checks_failed: { Icon: CircleX, label: "gitStatus.checksFailed" },
  changes_requested: { Icon: MessageSquareWarning, label: "gitStatus.changesRequested" },
} as const;

/** One PR/MR icon, followed by a marker when something needs attention. Shape and text carry it, not colour alone. */
function GitStatusIcon({ status }: { status: CardGitStatus }) {
  const t = useTranslations("tickets");
  const state = GIT_STATE[status.state];
  const alert = status.alert ? GIT_ALERT[status.alert] : null;
  const label = [t(state.label, { kind: status.kind.toUpperCase() }), alert ? t(alert.label) : null].filter(Boolean).join(", ");
  return (
    <span role="img" aria-label={label} title={label} data-slot="git-status" className="flex items-center gap-0.5">
      <state.Icon className={cn("size-3.5", state.tone)} aria-hidden="true" />
      {alert ? <alert.Icon className="size-3 text-destructive" aria-hidden="true" /> : null}
    </span>
  );
}

/** Board card (~68px): title (max 2 lines), then type dot, key, epic, priority, points, assignee. */
function TicketCard({
  projectKey,
  number,
  title,
  type,
  typeColor,
  typeName,
  priority,
  points,
  epic,
  assignee,
  blocked,
  gitStatus,
  selected,
  checklist,
  dueLabel,
  toneClassName,
  onClick,
  href,
  className,
}: TicketCardProps) {
  const t = useTranslations("tickets");
  const cardClassName = cn(
    "flex min-h-[68px] w-full flex-col gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-border-strong data-[selected]:border-primary data-[selected]:ring-2 data-[selected]:ring-ring/20",
    onClick && "cursor-pointer",
    toneClassName,
    className,
  );
  const content = (
    <>
      <span className="line-clamp-2 text-sm">{title}</span>
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <TypeDot type={type} color={typeColor} label={typeName} />
          <TicketKey projectKey={projectKey} number={number} />
          {epic ? (
            <Lozenge className="min-w-0">
              <span className="min-w-0 truncate">{epic}</span>
            </Lozenge>
          ) : null}
          {blocked ? <Lozenge tone="danger">{t("blocked")}</Lozenge> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {checklist && checklist.total > 0 ? <ChecklistProgressChip done={checklist.done} total={checklist.total} /> : null}
          {dueLabel ? (
            <span
              role="img"
              className="flex items-center gap-1 text-[11px] whitespace-nowrap text-muted-foreground"
              aria-label={`${t("dueDate")}: ${dueLabel}`}
            >
              <CalendarDays className="size-3.5" aria-hidden="true" />
              <span aria-hidden="true">{dueLabel}</span>
            </span>
          ) : null}
          {gitStatus ? <GitStatusIcon status={gitStatus} /> : null}
          <PriorityIcon priority={priority} />
          {points != null ? <span className="text-[11px] text-muted-foreground">{points}</span> : null}
          {assignee ? <UserAvatar id={assignee.id} name={assignee.name} src={assignee.avatarUrl} className="size-[22px]" /> : null}
        </div>
      </div>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        data-slot="ticket-card"
        data-selected={selected || undefined}
        className={cardClassName}
        onClick={(event) => {
          if (!isPlainPrimaryClick(event)) return;
          event.preventDefault();
          onClick?.(event);
        }}
      >
        {content}
      </Link>
    );
  }

  return (
    <button type="button" data-slot="ticket-card" data-selected={selected || undefined} className={cardClassName} onClick={onClick}>
      {content}
    </button>
  );
}

export { TicketCard };
