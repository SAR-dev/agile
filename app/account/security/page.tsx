import { eq } from "drizzle-orm";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { getSession, listSessions } from "@/lib/auth/session";
import { formatDateTime } from "@/lib/format/date";
import { describeDevice } from "@/lib/user-agent";
import { SecurityClient } from "./security-client";

export const instant = false;

export default async function SecurityPage() {
  const session = await getSession();

  if (!session) {
    return (
      <>
        <ShellBreadcrumb items={["Account", "Security"]} />
        <div className="flex flex-col gap-5 p-5">
          <PageHeader title="Security" meta="Two-factor authentication and active sessions" />
          <p className="text-sm text-muted-foreground">Sign in to manage your security settings.</p>
          <Button asChild className="w-fit">
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </>
    );
  }

  const [dbSessions, userRows] = await Promise.all([
    listSessions(session.userId),
    db.select({ totpEnabled: users.totpEnabled }).from(users).where(eq(users.id, session.userId)).limit(1),
  ]);

  // This device first, then the most recently active sessions.
  const rows = [...dbSessions]
    .sort((a, b) => {
      if (a.id === session.id) return -1;
      if (b.id === session.id) return 1;
      return (b.lastSeenAt ?? b.createdAt).getTime() - (a.lastSeenAt ?? a.createdAt).getTime();
    })
    .map((row) => ({
      id: row.id,
      device: describeDevice(row.userAgent),
      kind: /iphone|android|mobile/i.test(row.userAgent ?? "") ? ("mobile" as const) : ("desktop" as const),
      ip: row.ip ?? "—",
      lastActive: formatDateTime((row.lastSeenAt ?? row.createdAt).toISOString()),
      signedIn: formatDateTime(row.createdAt.toISOString()),
      current: row.id === session.id,
    }));

  return (
    <>
      <ShellBreadcrumb items={["Account", "Security"]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader title="Security" meta="Two-factor authentication and active sessions" />
        <SecurityClient sessions={rows} currentSessionId={session.id} totpEnabled={userRows[0]?.totpEnabled ?? false} />
      </div>
    </>
  );
}
