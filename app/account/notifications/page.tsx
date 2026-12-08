import { redirect } from "next/navigation";
import type { NotificationSettingRow } from "@/components/notifications/notification-settings-matrix";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getCtx } from "@/lib/permissions/ctx";
import type { Digest } from "@/lib/preferences/service";
import * as preferencesService from "@/lib/preferences/service";
import { NotificationSettingsClient } from "./notifications-client";

export const instant = false;

const TYPE_META: Record<string, { label: string; description: string }> = {
  assigned: { label: "Assigned to me", description: "An issue is assigned to you" },
  mentioned: { label: "Mentions", description: "Someone @mentions you" },
  replied: { label: "Replies", description: "Someone replies to your comment" },
  commented: { label: "Watched issues", description: "A new comment on an issue you follow" },
  status_changed: { label: "Status changes", description: "The status of an issue you follow changes" },
  page_commented: { label: "Page comments", description: "A comment on a wiki page you follow" },
};

export default async function NotificationSettingsPage() {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const preferences = await preferencesService.listPreferences(ctx);

  const rows: NotificationSettingRow[] = Object.entries(preferences.types).map(([type, channels]) => {
    const meta = TYPE_META[type] ?? { label: type, description: "" };
    return {
      type,
      label: meta.label,
      description: meta.description,
      inApp: channels.inApp,
      email: channels.email,
    };
  });
  const digest: Digest = preferences.emailDigest === "daily" ? "daily" : "off";

  return (
    <>
      <ShellBreadcrumb items={["Account", "Notifications"]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title="Notifications" meta="Choose what you receive and where" />
        <NotificationSettingsClient rows={rows} digest={digest} timezone={preferences.timezone} />
      </div>
    </>
  );
}
