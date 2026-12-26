import { Ban } from "lucide-react";
import { useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

type BlockedBadgeProps = {
  /** Number of open blockers. Zero hides the badge. */
  count?: number;
  onOpen?: () => void;
  className?: string;
};

/** Shows that an open blocker exists; never relies on color alone. */
function BlockedBadge({ count = 1, onOpen, className }: BlockedBadgeProps) {
  const t = useTranslations("tickets");
  if (count <= 0) return null;
  const label = t("blockedBy", { count });
  const inner = (
    <>
      <Ban className="size-4" />
      <Lozenge tone="danger">{count > 1 ? t("blockedCount", { count }) : t("blocked")}</Lozenge>
    </>
  );
  const classes = cn(
    "inline-flex h-7 items-center gap-1 rounded-md outline-none hover:bg-destructive/10 focus-visible:ring-2 focus-visible:ring-ring/30",
    className,
  );
  if (onOpen) {
    return (
      <button type="button" data-slot="blocked-badge" aria-label={label} onClick={onOpen} className={classes}>
        {inner}
      </button>
    );
  }
  return (
    <span data-slot="blocked-badge" role="img" aria-label={label} className={classes}>
      {inner}
    </span>
  );
}

export { BlockedBadge };
