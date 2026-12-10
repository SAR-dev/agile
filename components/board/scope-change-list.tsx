import { Minus, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { IssueKey } from "@/components/ui/issue-meta";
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

/** Sprint scope changes: an explicit + / - marker, never color alone. */
function ScopeChangeList({ changes = SAMPLE, className }: ScopeChangeListProps) {
  const t = useTranslations("board");
  return (
    <ul data-slot="scope-change-list" className={cn("divide-y divide-border rounded-lg border border-border", className)}>
      {changes.map((item) => {
        const added = item.change === "added";
        const Icon = added ? Plus : Minus;
        return (
          <li key={item.id} className="flex h-8 items-center gap-2 px-2 text-sm">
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
            <IssueKey projectKey={item.projectKey} number={item.number} />
            <span className="min-w-0 flex-1 truncate">{item.title}</span>
            {item.points != null ? <span className="text-xs text-muted-foreground">{t("points", { count: item.points })}</span> : null}
            {item.when ? <span className="text-xs text-muted-foreground">{item.when}</span> : null}
          </li>
        );
      })}
    </ul>
  );
}

export type { ScopeChange, ScopeChangeListProps };
export { ScopeChangeList };
