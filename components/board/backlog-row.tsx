"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { IssueKey, type Priority, PriorityIcon, TypeDot } from "@/components/ui/issue-meta";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

type BacklogRowProps = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  type: string;
  typeColor?: string;
  typeName?: string;
  priority: Priority;
  category: StatusCategory;
  statusName?: string;
  points?: number | null;
  assignee?: { id: string; name: string; avatarUrl?: string | null } | null;
  selected?: boolean;
  onSelectChange?: (selected: boolean) => void;
  onOpen?: (opener: HTMLElement) => void;
  /** Full issue page URL; renders the title as a real link (modifier clicks open a new tab). */
  href?: string;
  className?: string;
};

/** 32px backlog row with a keyboard-accessible drag handle and bulk selection. */
function BacklogRow({
  id,
  projectKey,
  number,
  title,
  type,
  typeColor,
  typeName,
  priority,
  category,
  statusName,
  points,
  assignee,
  selected,
  onSelectChange,
  onOpen,
  href,
  className,
}: BacklogRowProps) {
  const t = useTranslations("board");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
    data: { title: `${projectKey}-${number}` },
  });

  return (
    <div
      ref={setNodeRef}
      data-slot="backlog-row"
      data-selected={selected || undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex min-h-8 flex-wrap items-center gap-x-2 border-b border-border/70 px-1 py-1 sm:h-8 sm:flex-nowrap sm:py-0 transition-colors hover:bg-accent/60 data-[selected]:bg-primary-subtle",
        isDragging && "opacity-50",
        className,
      )}
    >
      <button
        type="button"
        aria-label={t("dragNamed", { label: `${projectKey}-${number}` })}
        data-slot="backlog-row-handle"
        className="inline-flex min-h-6 min-w-6 touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-4" />
      </button>
      <Checkbox
        checked={selected ?? false}
        onCheckedChange={(checked) => onSelectChange?.(checked === true)}
        aria-label={t("selectNamed", { label: `${projectKey}-${number}` })}
      />
      <TypeDot type={type} color={typeColor} label={typeName} />
      {href ? (
        <Link
          href={href}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-sm max-sm:order-last max-sm:basis-full max-sm:pl-8 text-left text-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/40"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onOpen?.(event.currentTarget);
          }}
        >
          <IssueKey projectKey={projectKey} number={number} />
          <span className="min-w-0 truncate">{title}</span>
        </Link>
      ) : (
        <button
          type="button"
          onClick={(event) => onOpen?.(event.currentTarget)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-sm max-sm:order-last max-sm:basis-full max-sm:pl-8 text-left text-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <IssueKey projectKey={projectKey} number={number} />
          <span className="min-w-0 truncate">{title}</span>
        </button>
      )}
      <span aria-hidden="true" className="flex-1 sm:hidden" />
      <StatusLozenge category={category} label={statusName} />
      <PriorityIcon priority={priority} />
      {points != null ? <span className="text-xs text-muted-foreground">{points}</span> : null}
      {assignee ? <UserAvatar id={assignee.id} name={assignee.name} src={assignee.avatarUrl} className="size-5" /> : null}
    </div>
  );
}

export type { BacklogRowProps };
export { BacklogRow };
