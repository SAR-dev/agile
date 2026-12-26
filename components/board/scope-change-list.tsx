import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import { Skeleton } from "@/components/ui/skeleton";
import { TicketKey } from "@/components/ui/ticket-meta";
import { cn } from "@/lib/utils";

type ScopeChange = {
  id: string;
  projectKey: string;
  number: number;
  title: string;
  change: "added" | "removed";
  points?: number;
  when?: string;
};

type ScopeChangeListProps = {
  changes?: ScopeChange[];
  /** Wave 0 extension (A1): history predates sprint_ticket_history — show what exists, marked partial, never estimated. */
  partialHistory?: boolean;
  loading?: boolean;
  error?: string | null;
  className?: string;
};

const SAMPLE: ScopeChange[] = [
  { id: "s1", projectKey: "ENG", number: 44, title: "Invite email template with expiry notice", change: "added", points: 2, when: "Tue" },
  {
    id: "s2",
    projectKey: "ENG",
    number: 52,
    title: "Session list shows wrong device for Safari",
    change: "removed",
    points: 1,
    when: "Wed",
  },
  { id: "s3", projectKey: "ENG", number: 57, title: "Show last active date in session list", change: "added", points: 3, when: "Thu" },
];

/** Sprint scope changes: an explicit + / - marker, never color alone. Wave 0: real-data empty/loading/error and partial-history states. */
function ScopeChangeList({ changes, partialHistory, loading, error, className }: ScopeChangeListProps) {
  const t = useTranslations("board");
  const tp = useTranslations("sharedUi.partial");
  const tc = useTranslations("common");
  const td = useTranslations("sharedUi.setDiff");
  const rows = changes ?? SAMPLE;
  if (loading) {
    return (
      <div data-slot="scope-change-list" aria-busy="true" className={cn("flex flex-col gap-2", className)}>
        <span className="sr-only">{tc("loading")}</span>
        <Skeleton className="h-8" />
        <Skeleton className="h-8" />
      </div>
    );
  }
  if (error) {
    return (
      <div
        data-slot="scope-change-list"
        role="alert"
        className={cn("rounded-lg border border-border bg-card px-3 py-2 text-sm text-destructive", className)}
      >
        {error}
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div data-slot="scope-change-list" className={cn("flex flex-col items-start gap-1.5", className)}>
        {partialHistory ? <Lozenge>{tp("partialHistory")}</Lozenge> : null}
        <p className="w-full rounded-lg border border-dashed border-border-strong px-3 py-4 text-sm text-muted-foreground">
          {partialHistory ? tp("partialHistory") : td("noChanges")}
        </p>
      </div>
    );
  }
  return (
    <div data-slot="scope-change-list" className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      {partialHistory ? (
        <span className="self-start">
          <Lozenge>{tp("partialHistory")}</Lozenge>
        </span>
      ) : null}
      <ul className="divide-y divide-border rounded-lg border border-border">
        {rows.map((item) => {
          const added = item.change === "added";
          const Icon = added ? Plus : Minus;
          return (
            <li key={item.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 sm:h-8 sm:flex-nowrap sm:py-0 px-2 text-sm">
              <span
                role="img"
                aria-label={added ? t("addedToSprint") : t("removedFromSprint")}
                className={cn(
                  "flex size-4 shrink-0 items-center justify-center rounded-md",
                  added ? "bg-status-done-bg text-status-done-fg" : "bg-secondary text-destructive",
                )}
              >
                <Icon className="size-4" />
              </span>
              <TicketKey projectKey={item.projectKey} number={item.number} className="mr-auto sm:mr-0" />
              <span className="order-last line-clamp-2 basis-full break-words pl-6 sm:pl-0 sm:order-none sm:block sm:min-w-0 sm:flex-1 sm:basis-auto sm:truncate">
                {item.title}
              </span>
              {item.points != null ? <span className="text-xs text-muted-foreground">{t("points", { count: item.points })}</span> : null}
              {item.when ? <span className="text-xs text-muted-foreground">{item.when}</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export type { ScopeChange, ScopeChangeListProps };
export { ScopeChangeList };
