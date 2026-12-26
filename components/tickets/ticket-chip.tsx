import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { TicketKey } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

type TicketChipProps = {
  projectKey: string;
  number: number;
  title: string;
  category: StatusCategory;
  statusName?: string;
  onClick?: () => void;
  className?: string;
};

/** Inline ticket reference. The trailing lozenge reflects the ticket's current status. */
function TicketChip({ projectKey, number, title, category, statusName, onClick, className }: TicketChipProps) {
  const content = (
    <>
      <TicketKey projectKey={projectKey} number={number} />
      <span className="max-w-40 min-w-0 truncate text-sm">{title}</span>
      <StatusLozenge category={category} label={statusName} />
    </>
  );
  const classes = cn(
    "inline-flex h-7 max-w-full items-center gap-1.5 rounded-md border border-border bg-card px-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30",
    onClick && "cursor-pointer",
    className,
  );

  if (onClick) {
    return (
      <button type="button" data-slot="ticket-chip" onClick={onClick} className={classes}>
        {content}
      </button>
    );
  }
  return (
    <span data-slot="ticket-chip" className={classes}>
      {content}
    </span>
  );
}

export { TicketChip };
