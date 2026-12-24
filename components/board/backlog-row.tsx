"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { UserAvatar } from "@/components/ui/avatar";
import { Checkbox } from "@/components/ui/checkbox";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { type Priority, PriorityIcon, TicketKey, TypeDot } from "@/components/ui/ticket-meta";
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
  /** Full ticket page URL; renders the title as a real link (modifier clicks open a new tab). */
  href?: string;
  className?: string;
  /** Render the row in a DragOverlay: no sortable registration, just the floating face. */
  isOverlay?: boolean;
  /** Set while the row has an unsaved move. */
  pending?: {
    /** Saved section name, when the section changed. */
    fromSection: string | null;
    error?: string;
    disabled: boolean;
    onUndo: () => void;
  };
  /** Blocks dragging while moves are being saved. */
  dragDisabled?: boolean;
};

type Sortable = Partial<ReturnType<typeof useSortable>>;

/** 32px backlog row with a keyboard-accessible drag handle and bulk selection. */
function BacklogRowFace({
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
  isOverlay,
  pending,
  sortable = {},
}: BacklogRowProps & { sortable?: Sortable }) {
  const t = useTranslations("board");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = sortable;

  return (
    <div
      ref={setNodeRef}
      data-slot="backlog-row"
      data-selected={selected || undefined}
      style={{ transform: CSS.Transform.toString(transform ?? null), transition }}
      className={cn(
        "flex min-h-8 flex-wrap items-center gap-x-2 border-b border-border/70 px-1 py-1 sm:h-8 sm:flex-nowrap sm:py-0 transition-colors hover:bg-accent/60 data-[selected]:bg-primary-subtle",
        pending && "rounded-md bg-card ring-2 ring-primary ring-inset",
        pending?.error && "sm:h-auto sm:flex-wrap sm:py-1",
        isDragging && "opacity-40",
        isOverlay && "cursor-grabbing rounded-md bg-card shadow-md ring-1 ring-ring/30",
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
          data-slot="backlog-row-title"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-sm max-sm:order-last max-sm:basis-full max-sm:pl-8 text-left text-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/40"
          onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            onOpen?.(event.currentTarget);
          }}
        >
          <TicketKey projectKey={projectKey} number={number} />
          <span className="min-w-0 truncate">{title}</span>
        </Link>
      ) : (
        <button
          type="button"
          onClick={(event) => onOpen?.(event.currentTarget)}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-sm max-sm:order-last max-sm:basis-full max-sm:pl-8 text-left text-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <TicketKey projectKey={projectKey} number={number} />
          <span className="min-w-0 truncate">{title}</span>
        </button>
      )}
      <span aria-hidden="true" className="flex-1 sm:hidden" />
      {pending ? (
        <span className="flex items-center gap-x-2 text-[11px]">
          <span className="rounded bg-primary px-1.5 py-0.5 font-semibold text-primary-foreground">{t("notSaved")}</span>
          {pending.fromSection ? <span className="text-muted-foreground">{t("wasStatus", { status: pending.fromSection })}</span> : null}
          <button
            type="button"
            disabled={pending.disabled}
            aria-label={t("undoNamed", { label: `${projectKey}-${number}` })}
            onClick={pending.onUndo}
            className="min-h-6 rounded px-1 font-medium text-primary underline underline-offset-2 disabled:opacity-50"
          >
            {t("undo")}
          </button>
        </span>
      ) : null}
      <StatusLozenge category={category} label={statusName} />
      <PriorityIcon priority={priority} />
      {points != null ? <span className="text-xs text-muted-foreground">{points}</span> : null}
      {assignee ? <UserAvatar id={assignee.id} name={assignee.name} src={assignee.avatarUrl} className="size-5" /> : null}
      {pending?.error ? <p className="basis-full pl-8 text-destructive text-[11px]">{pending.error}</p> : null}
    </div>
  );
}

function SortableRow(props: BacklogRowProps) {
  const sortable = useSortable({
    id: props.id,
    data: { title: `${props.projectKey}-${props.number}` },
    disabled: { draggable: props.dragDisabled },
  });
  return <BacklogRowFace {...props} sortable={sortable} />;
}

/** dnd-kit sortable backlog row. Use `isOverlay` inside DragOverlay. */
function BacklogRow(props: BacklogRowProps) {
  return props.isOverlay ? <BacklogRowFace {...props} /> : <SortableRow {...props} />;
}

export type { BacklogRowProps };
export { BacklogRow };
