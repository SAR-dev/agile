import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { NotificationSettingRow } from "@/components/notifications/notification-settings-matrix";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { hasFeedToken } from "@/lib/feeds/service";
import { IN_APP_ONLY_TYPES } from "@/lib/notifications/types";
import { getCtx } from "@/lib/permissions/ctx";
import type { Digest } from "@/lib/preferences/service";
import * as preferencesService from "@/lib/preferences/service";
import { NotificationSettingsClient } from "./notifications-client";

export const instant = false;

export default async function NotificationSettingsPage() {
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const [t, nav, enums] = await Promise.all([getTranslations("account"), getTranslations("nav"), getTranslations("enums")]);
  const TYPE_META: Record<string, { label: string; description: string }> = {
    assigned: { label: enums("notificationType.assigned.label"), description: enums("notificationType.assigned.description") },
    mentioned: { label: enums("notificationType.mentioned.label"), description: enums("notificationType.mentioned.description") },
    replied: { label: enums("notificationType.replied.label"), description: enums("notificationType.replied.description") },
    commented: { label: enums("notificationType.commented.label"), description: enums("notificationType.commented.description") },
    status_changed: {
      label: enums("notificationType.status_changed.label"),
      description: enums("notificationType.status_changed.description"),
    },
    page_commented: {
      label: enums("notificationType.page_commented.label"),
      description: enums("notificationType.page_commented.description"),
    },
    due_soon: {
      label: enums("notificationType.due_soon.label"),
      description: enums("notificationType.due_soon.description"),
    },
    role_changed: {
      label: enums("notificationType.role_changed.label"),
      description: enums("notificationType.role_changed.description"),
    },
    page_review_due: {
      label: enums("notificationType.page_review_due.label"),
      description: enums("notificationType.page_review_due.description"),
    },
    page_published: {
      label: enums("notificationType.page_published.label"),
      description: enums("notificationType.page_published.description"),
    },
    page_updated: {
      label: enums("notificationType.page_updated.label"),
      description: enums("notificationType.page_updated.description"),
    },
    access_requested: {
      label: enums("notificationType.access_requested.label"),
      description: enums("notificationType.access_requested.description"),
    },
    access_decided: {
      label: enums("notificationType.access_decided.label"),
      description: enums("notificationType.access_decided.description"),
    },
    meeting_invited: {
      label: enums("notificationType.meeting_invited.label"),
      description: enums("notificationType.meeting_invited.description"),
    },
    meeting_rescheduled: {
      label: enums("notificationType.meeting_rescheduled.label"),
      description: enums("notificationType.meeting_rescheduled.description"),
    },
    meeting_reminder: {
      label: enums("notificationType.meeting_reminder.label"),
      description: enums("notificationType.meeting_reminder.description"),
    },
    automation: { label: enums("notificationType.automation.label"), description: enums("notificationType.automation.description") },
  };

  const preferences = await preferencesService.listPreferences(ctx);

  const rows: NotificationSettingRow[] = Object.entries(preferences.types).map(([type, channels]) => {
    const meta = TYPE_META[type] ?? { label: type, description: "" };
    return {
      type,
      label: meta.label,
      description: meta.description,
      inApp: channels.inApp,
      email: channels.email,
      inAppOnly: IN_APP_ONLY_TYPES.has(type),
    };
  });
  const digest: Digest = preferences.emailDigest === "daily" ? "daily" : "off";

  return (
    <>
      <ShellBreadcrumb items={[nav("account"), nav("notifications")]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title={nav("notifications")} meta={t("notificationsMeta")} />
        <NotificationSettingsClient rows={rows} digest={digest} hasFeedToken={await hasFeedToken(ctx)} />
      </div>
    </>
  );
}
