import { Construction } from "lucide-react";
import { useTranslations } from "next-intl";
import { StatusShell } from "./status-shell";

type MaintenancePageProps = {
  title?: string;
  description?: string;
  window?: string;
  className?: string;
};

/** Static-style 503 page intended to be served directly by the app during maintenance. No client JS. */
function MaintenancePage({ title, description, window, className }: MaintenancePageProps) {
  const t = useTranslations("system");
  const maintenanceWindow = window ?? t("maintenanceWindowDefault");
  return (
    <StatusShell
      slot="maintenance-page"
      icon={Construction}
      eyebrow={
        <span className="mx-auto rounded-md bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {t("maintenanceBadge")}
        </span>
      }
      title={title ?? t("maintenanceTitle")}
      description={
        <>
          <p className="text-sm text-muted-foreground">{description ?? t("maintenanceDescription")}</p>
          <p className="text-xs text-muted-foreground">{t("maintenanceWindow", { window: maintenanceWindow })}</p>
        </>
      }
      className={className}
    >
      <p role="status" className="text-xs text-muted-foreground">
        {t("maintenanceStatus")}
      </p>
      {/* Plain link, no client JS: this page may be served while the app is down. */}
      <a href="/" className="text-xs text-primary underline-offset-4 hover:underline">
        {t("tryAgain")}
      </a>
    </StatusShell>
  );
}

export { MaintenancePage };
