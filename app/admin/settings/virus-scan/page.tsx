import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getVirusScanSettings } from "@/lib/admin/service";
import { getVirusScanStatus } from "@/lib/attachments/virus-scan";
import { env } from "@/lib/env";
import { requireAdminPage } from "../../_guard";
import { VirusScanSection } from "./virus-scan-section-client";

export const instant = false;

export default async function AdminVirusScanPage() {
  const ctx = await requireAdminPage();
  const [t, nav, settings, status] = await Promise.all([
    getTranslations("admin"),
    getTranslations("nav"),
    getVirusScanSettings(ctx),
    getVirusScanStatus(),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("virusScanning")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("virusScanning")} meta={t("virusScanMeta")} />
        <VirusScanSection initial={settings} masterEnabled={env.VIRUS_SCAN_ENABLED} status={status} />
      </div>
    </>
  );
}
