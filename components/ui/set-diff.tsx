import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/ui/empty-state";
import { TicketKey } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

export type SetDiffEntry = {
  id: string;
  projectKey?: string;
  number?: number;
  title: string;
  note?: string;
};

type SetDiffProps = {
  added?: SetDiffEntry[];
  removed?: SetDiffEntry[];
  changed?: SetDiffEntry[];
  className?: string;
};

function DiffGroup({
  heading,
  entries,
  emptyLabel,
  className,
}: {
  heading: string;
  entries: SetDiffEntry[];
  emptyLabel: string;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{heading}</p>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {entries.map((entry) => (
            <li key={entry.id} className="flex min-w-0 items-center gap-2 rounded-md border border-border bg-card px-2 py-1.5 text-sm">
              {entry.projectKey && entry.number != null ? (
                <TicketKey projectKey={entry.projectKey} number={entry.number} className="shrink-0" />
              ) : null}
              <span className="min-w-0 flex-1 truncate">{entry.title}</span>
              {entry.note ? <span className="shrink-0 truncate text-xs text-muted-foreground">{entry.note}</span> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Added / removed / changed ticket list between two snapshots (Wave 0). Pairs with `diffTicketSets` in lib/sharedUi. */
function SetDiff({ added = [], removed = [], changed = [], className }: SetDiffProps) {
  const t = useTranslations("sharedUi.setDiff");
  const hasChanges = added.length + removed.length + changed.length > 0;
  if (!hasChanges) {
    return (
      <div data-slot="set-diff" className={className}>
        <EmptyState title={t("noChanges")} />
      </div>
    );
  }
  return (
    <div data-slot="set-diff" className={cn("grid grid-cols-1 gap-4 md:grid-cols-3", className)}>
      <DiffGroup heading={t("added")} entries={added} emptyLabel={t("emptyGroup")} />
      <DiffGroup heading={t("changed")} entries={changed} emptyLabel={t("emptyGroup")} />
      <DiffGroup heading={t("removed")} entries={removed} emptyLabel={t("emptyGroup")} />
    </div>
  );
}

export type { SetDiffProps };
export { SetDiff };
