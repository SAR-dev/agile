import { getTranslations } from "next-intl/server";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getImageSettings } from "@/lib/admin/service";
import { requireAdminPage } from "../../_guard";
import { AdminImageSettingsClient } from "./images-client";

export const instant = false;

export default async function AdminImageSettingsPage() {
  const ctx = await requireAdminPage();
  const [t, nav] = await Promise.all([getTranslations("admin"), getTranslations("nav")]);
  const settings = await getImageSettings(ctx);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("imageSettings")]} />
      <PageHeader title={nav("imageSettings")} meta={t("imagesMeta")} />
      <PageBody>
        <AdminImageSettingsClient initial={settings} />
      </PageBody>
    </>
  );
}
