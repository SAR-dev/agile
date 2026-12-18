import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * Fixed "Demo mode" badge: shown on the login pages and in the app shell while DEMO_MODE is on, so a demo
 * is never mistaken for a real instance. It has no menu or action. Callers read the flag on the server
 * (`isDemoMode()`) and render this only when it is on; client components never read env themselves.
 */
function DemoBadge({ className }: { className?: string }) {
  const t = useTranslations("auth");
  return (
    <span
      data-slot="demo-badge"
      title={t("demoBadgeHint")}
      className={cn(
        "inline-flex h-[18px] shrink-0 items-center rounded-full border border-panel-warning-border bg-panel-warning-bg px-2 text-[11px] leading-none font-medium whitespace-nowrap text-panel-warning-fg",
        className,
      )}
    >
      {t("demoBadge")}
    </span>
  );
}

export { DemoBadge };
