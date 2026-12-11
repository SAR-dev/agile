import { useTranslations } from "next-intl";
import { IssueKey } from "@/components/ui/issue-meta";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { cn, formatIssueKey } from "@/lib/utils";

type IssueChipProps = {
  projectKey: string;
  number: number;
  title: string;
  category: StatusCategory;
  statusName?: string;
  onClick?: () => void;
  className?: string;
};

/** Inline issue reference. The trailing lozenge reflects the issue's current status. */
function IssueChip({ projectKey, number, title, category, statusName, onClick, className }: IssueChipProps) {
  const t = useTranslations("issues");
  const content = (
    <>
      <IssueKey projectKey={projectKey} number={number} />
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
      <button
        type="button"
        data-slot="issue-chip"
        aria-label={t("openIssue", { key: formatIssueKey(projectKey, number), title })}
        onClick={onClick}
        className={classes}
      >
        {content}
      </button>
    );
  }
  return (
    <span data-slot="issue-chip" className={classes}>
      {content}
    </span>
  );
}

export { IssueChip };
