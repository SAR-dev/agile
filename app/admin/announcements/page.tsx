import { desc } from "drizzle-orm";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { db } from "@/db/index";
import { announcements } from "@/db/schema/announcements";
import { formatDateTime } from "@/lib/format/date";
import { requireAdminPage } from "../_guard";
import { AdminAnnouncementsClient } from "./admin-announcements-client";

export const instant = false;

export default async function AdminAnnouncementsPage() {
  await requireAdminPage();
  const rows = await db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(50);

  return (
    <>
      <ShellBreadcrumb items={["System admin", "Announcements"]} />
      <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="Announcements" meta="Shown in the app shell to signed-in users" />
        <AdminAnnouncementsClient
          announcements={rows.map((row) => ({
            id: row.id,
            message: row.message,
            kind: row.kind,
            active: row.active,
            endsAt: row.endsAt ? formatDateTime(row.endsAt.toISOString()) : null,
          }))}
        />
      </main>
    </>
  );
}
