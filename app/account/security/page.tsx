import { eq } from "drizzle-orm";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { getSession, listSessions } from "@/lib/auth/session";
import { formatDateTime, mockApi } from "@/lib/mock/api";
import { describeDevice } from "@/lib/user-agent";
import { SecurityClient } from "./security-client";

export const instant = false;

export default async function SecurityPage() {
  const [workspaces, session] = await Promise.all([mockApi.workspaces(), getSession()]);
  const frameWorkspace = workspaces[0] ?? { slug: "acme", name: "Workspace", initials: "WS" };

  if (!session) {
    return (
      <AppFrame workspace={frameWorkspace} section="account" accountPage="security" breadcrumb={["Account", "Security"]}>
        <div className="flex flex-col gap-5 p-5">
          <PageHeader title="Security" meta="Two-factor authentication and active sessions" />
          <p className="text-sm text-muted-foreground">Sign in to manage your security settings.</p>
          <Button asChild className="w-fit">
            <a href="/login">Sign in</a>
          </Button>
        </div>
      </AppFrame>
    );
  }

  const [dbSessions, userRows] = await Promise.all([
    listSessions(session.userId),
    db.select({ totpEnabled: users.totpEnabled }).from(users).where(eq(users.id, session.userId)).limit(1),
  ]);

  const rows = dbSessions.map((row) => ({
    id: row.id,
    device: describeDevice(row.userAgent),
    kind: /iphone|android|mobile/i.test(row.userAgent ?? "") ? ("mobile" as const) : ("desktop" as const),
    ip: row.ip ?? "—",
    lastActive: formatDateTime((row.lastSeenAt ?? row.expiresAt).toISOString()),
    current: row.id === session.id,
  }));

  return (
    <AppFrame workspace={frameWorkspace} section="account" accountPage="security" breadcrumb={["Account", "Security"]}>
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title="Security" meta="Two-factor authentication and active sessions" />
        <SecurityClient sessions={rows} currentSessionId={session.id} totpEnabled={userRows[0]?.totpEnabled ?? false} />
      </div>
    </AppFrame>
  );
}
