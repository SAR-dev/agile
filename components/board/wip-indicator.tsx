import { Gauge } from "lucide-react";
import { useTranslations } from "next-intl";
import { Lozenge } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";

type WipIndicatorProps = {
  count: number;
  limit?: number | null;
  className?: string;
};

/** Column-header count vs. its WIP limit, with an over-limit state (Wave 0). */
function WipIndicator({ count, limit, className }: WipIndicatorProps) {
  const t = useTranslations("wave0.wip");
  const hasLimit = limit != null && limit > 0;
  const over = hasLimit && count > limit;
  const aria = hasLimit ? (over ? t("overLimitAria", { count, limit }) : t("withinLimitAria", { count, limit })) : String(count);
  return (
    <Lozenge
      data-slot="wip-indicator"
      tone={over ? "danger" : "neutral"}
      className={cn("font-mono", className)}
      role="img"
      aria-label={aria}
      title={aria}
    >
      <Gauge className="size-3" aria-hidden="true" />
      <span aria-hidden="true">{hasLimit ? t("label", { count, limit }) : count}</span>
    </Lozenge>
  );
}

export function wipIsOver(count: number, limit?: number | null): boolean {
  return limit != null && limit > 0 && count > limit;
}

export type { WipIndicatorProps };
export { WipIndicator };
