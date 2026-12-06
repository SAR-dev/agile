import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { mockApi } from "@/lib/mock/api";
import { NotificationSettingsClient } from "./notifications-client";

export default async function NotificationSettingsPage() {
  const workspaces = await mockApi.workspaces();
  const frameWorkspace = workspaces[0] ?? { slug: "acme", name: "Workspace", initials: "WS" };

  return (
    <AppFrame workspace={frameWorkspace} section="account" accountPage="notifications" breadcrumb={["Account", "Notifications"]}>
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title="Notifications" meta="Choose what you receive and where" />
        <NotificationSettingsClient />
      </div>
    </AppFrame>
  );
}
