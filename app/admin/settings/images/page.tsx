import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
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
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("imageSettings")} meta={t("imagesMeta")} />
        <AdminImageSettingsClient initial={settings} />
      </div>
    </>
  );
}
