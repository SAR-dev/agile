import { useTranslations } from "next-intl";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { TicketKey, TypeDot } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

export type TicketListRow = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  statusName: string;
  category: StatusCategory;
  type?: string;
  typeColor?: string;
  typeName?: string;
  /** Already formatted for display, e.g. "2h ago". */
  meta?: string;
};

type TicketRowsProps = {
  items: readonly TicketListRow[];
  slot: string;
  emptyLabel: string;
  metaLabel: string;
  className?: string;
};

function TicketRows({ items, slot, emptyLabel, metaLabel, className }: TicketRowsProps) {
  const t = useTranslations("home");
  return (
    <div data-slot={slot} className={cn("divide-y divide-border", className)}>
      {items.length === 0 ? <p className="px-2 py-3 text-xs text-muted-foreground">{emptyLabel}</p> : null}
      {items.map((row) => (
        <div
          key={row.id}
          data-slot="ticket-row"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 py-2 transition-colors hover:bg-accent/60 sm:h-8 sm:flex-nowrap sm:py-0"
        >
          <TypeDot type={row.type ?? "task"} color={row.typeColor} label={row.typeName} />
          <TicketKey projectKey={row.projectKey} number={row.number} className="mr-auto sm:mr-0" />
          <span className="order-last line-clamp-2 basis-full pl-4 text-sm break-words sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate sm:pl-0">
            {row.title}
          </span>
          <StatusLozenge category={row.category} label={row.statusName} />
          {row.meta ? (
            <span
              className="w-14 shrink-0 text-right text-xs text-muted-foreground"
              title={t("rowMeta", { label: metaLabel, meta: row.meta })}
            >
              {row.meta}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** Recently viewed tickets for the Home page. */
function RecentRows({ items, className }: { items: readonly TicketListRow[]; className?: string }) {
  const t = useTranslations("home");
  return <TicketRows items={items} slot="recent-rows" emptyLabel={t("noRecentTickets")} metaLabel={t("viewed")} className={className} />;
}

/** Starred tickets for the Home page. */
function StarredRows({ items, className }: { items: readonly TicketListRow[]; className?: string }) {
  const t = useTranslations("home");
  return <TicketRows items={items} slot="starred-rows" emptyLabel={t("noStarredTickets")} metaLabel={t("starred")} className={className} />;
}

export type { TicketRowsProps };
export { RecentRows, StarredRows };
