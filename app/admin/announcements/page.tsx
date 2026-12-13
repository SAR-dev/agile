import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { listAdminAnnouncements } from "@/lib/admin/service";
import { formatDateTime } from "@/lib/format/date";
import { requireAdminPage } from "../_guard";
import { AdminAnnouncementsClient } from "./admin-announcements-client";

export const instant = false;

export default async function AdminAnnouncementsPage() {
  const ctx = await requireAdminPage();
  const [t, nav, locale] = await Promise.all([getTranslations("admin"), getTranslations("nav"), getLocale()]);
  const rows = await listAdminAnnouncements(ctx);

  return (
    <>
      <ShellBreadcrumb items={[nav("systemAdmin"), nav("announcements")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("announcements")} meta={t("announcementsMeta")} />
        <AdminAnnouncementsClient
          announcements={rows.map((row) => ({
            id: row.id,
            message: row.message,
            kind: row.kind,
            active: row.active,
            endsAt: row.endsAt ? formatDateTime(row.endsAt.toISOString(), locale) : null,
          }))}
        />
      </div>
    </>
  );
}
