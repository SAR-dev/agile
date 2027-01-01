import { getTranslations } from "next-intl/server";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getVideoSettings } from "@/lib/admin/service";
import { requireAdminPage } from "../../_guard";
import { AdminVideoSettingsClient } from "./video-settings-client";

export const instant = false;

export default async function AdminVideoSettingsPage() {
  const ctx = await requireAdminPage();
  const [t, nav] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const settings = await getVideoSettings(ctx);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("videoSettings")]} />
      <PageHeader title={nav("videoSettings")} meta={t("videoMeta")} />
      <PageBody>
        <AdminVideoSettingsClient initial={settings} />
      </PageBody>
    </>
  );
}
