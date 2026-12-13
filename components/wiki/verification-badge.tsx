import { BadgeCheck, CircleAlert, CircleHelp, Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

export type VerificationState = "verified" | "review-due" | "stale" | "unverified";

const META: Record<
  VerificationState,
  { icon: typeof BadgeCheck; chip: string; labelKey: "verified" | "reviewDue" | "stale" | "unverified" }
> = {
  verified: { icon: BadgeCheck, chip: "bg-status-done-bg text-status-done-fg", labelKey: "verified" },
  "review-due": { icon: Timer, chip: "bg-panel-note-bg text-panel-note-fg", labelKey: "reviewDue" },
  stale: { icon: CircleAlert, chip: "bg-danger-subtle text-danger-strong", labelKey: "stale" },
  unverified: { icon: CircleHelp, chip: "bg-secondary text-neutral-strong", labelKey: "unverified" },
};

type VerificationBadgeProps = {
  state: VerificationState;
  owner?: string;
  /** Pre-formatted checked/review date label. */
  dateLabel?: string;
  className?: string;
};

/** Verified / review-due / stale badge with owner and date (Wave 0). Icon + text, never colour alone. */
function VerificationBadge({ state, owner, dateLabel, className }: VerificationBadgeProps) {
  const t = useTranslations("sharedUi.verification");
  const meta = META[state];
  const Icon = meta.icon;
  const detail = [owner ? `${t("owner")}: ${owner}` : null, dateLabel ? t("checkedY", { date: dateLabel }) : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <span data-slot="verification-badge" className={cn("inline-flex items-center gap-1.5", className)}>
      <Lozenge className={meta.chip}>
        <Icon className="size-3" aria-hidden="true" />
        {t(meta.labelKey)}
      </Lozenge>
      {detail ? <span className="text-xs break-words text-muted-foreground">{detail}</span> : null}
    </span>
  );
}

export type { VerificationBadgeProps };
export { VerificationBadge };
