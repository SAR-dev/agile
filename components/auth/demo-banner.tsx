import { useTranslations } from "next-intl";

/**
 * The "Demo mode" strip. The sign-in and code pages render it above the auth layout while DEMO_MODE is on;
 * no other page shows it. It has no menu or action. Its height is fixed (`h-7`, mirrored in app/globals.css) so the full-height
 * auth layout shrinks by it instead of gaining page scroll. Those pages read the flag on the server (`isDemoMode()`);
 * client components never read env themselves.
 */
function DemoBanner() {
  const t = useTranslations("auth");
  return (
    <div
      data-slot="demo-banner"
      title={t("demoBadgeHint")}
      className="flex h-7 items-center justify-center gap-2 overflow-hidden border-b border-panel-warning-border bg-panel-warning-bg px-3 text-xs whitespace-nowrap text-panel-warning-fg"
    >
      <span data-slot="demo-badge" className="shrink-0 font-medium">
        {t("demoBadge")}
      </span>
      <span className="hidden min-w-0 truncate md:inline">{t("demoBadgeHint")}</span>
    </div>
  );
}

export { DemoBanner };
