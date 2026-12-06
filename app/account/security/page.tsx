import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { formatDateTime, mockApi } from "@/lib/mock/api";
import { SecurityClient } from "./security-client";

export default async function SecurityPage() {
  const [sessions, workspaces] = await Promise.all([mockApi.sessions(), mockApi.workspaces()]);
  const frameWorkspace = workspaces[0] ?? { slug: "acme", name: "Workspace", initials: "WS" };

  const rows = sessions.map((session) => ({
    id: session.id,
    device: `${session.device} · ${session.browser}`,
    kind: session.device.toLowerCase().includes("iphone") ? ("mobile" as const) : ("desktop" as const),
    ip: session.ip,
    lastActive: formatDateTime(session.lastActive),
    current: session.current,
  }));

  return (
    <AppFrame workspace={frameWorkspace} section="settings" breadcrumb={["Account", "Security"]}>
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title="Security" meta="Two-factor authentication and active sessions" />
        <SecurityClient sessions={rows} />
      </div>
    </AppFrame>
  );
}
