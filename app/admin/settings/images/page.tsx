import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getImageSettings, getVirusScanSettings } from "@/lib/admin/service";
import { getVirusScanStatus } from "@/lib/attachments/virus-scan";
import { env } from "@/lib/env";
import { requireAdminPage } from "../../_guard";
import { AdminImageSettingsClient } from "./images-client";
import { VirusScanSection } from "./virus-scan-section-client";

export const instant = false;

export default async function AdminImageSettingsPage() {
  const ctx = await requireAdminPage();
  const [t, nav] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const settings = await getImageSettings(ctx);
  const virusScan = await getVirusScanSettings(ctx);
  const virusScanStatus = await getVirusScanStatus();

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("imageSettings")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("imageSettings")} meta={t("imagesMeta")} />
        <AdminImageSettingsClient initial={settings} />
        <VirusScanSection initial={virusScan} masterEnabled={env.VIRUS_SCAN_ENABLED} status={virusScanStatus} />
      </div>
    </>
  );
}
