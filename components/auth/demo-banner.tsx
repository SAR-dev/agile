import { useTranslations } from "next-intl";

/**
 * The one "Demo mode" strip. The root layout renders it once, above every page, while DEMO_MODE is on, so a
 * demo is never mistaken for a real instance: on login, the workspace picker, the app shell and the error
 * pages alike. It has no menu or action. Its height is fixed (`h-7`, mirrored in app/globals.css) so full-height
 * pages shrink by it instead of gaining page scroll. The layout reads the flag on the server (`isDemoMode()`);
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
