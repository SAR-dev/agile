import { desc } from "drizzle-orm";
import Link from "next/link";

import { PageHeader } from "@/components/shell/page-header";
import { db } from "@/db/index";
import { adminAudit } from "@/db/schema/admin";
import { users } from "@/db/schema/identity";
import { workspaces } from "@/db/schema/workspaces";
import { formatDateTime } from "@/lib/format/date";
import { requireAdminPage } from "./_guard";

/** Read-only overview for system admins. Role changes stay CLI-only. */
export const instant = false;

export default async function AdminPage() {
  await requireAdminPage();

  const [allWorkspaces, allUsers, audit] = await Promise.all([
    db.select({ id: workspaces.id, name: workspaces.name, slug: workspaces.slug }).from(workspaces).orderBy(workspaces.name),
    db
      .select({ id: users.id, name: users.name, email: users.email, systemRole: users.systemRole, deactivated: users.deactivatedAt })
      .from(users)
      .orderBy(users.name),
    db.select().from(adminAudit).orderBy(desc(adminAudit.createdAt)).limit(50),
  ]);

  return (
    <main className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
      <PageHeader title="System admin" meta="Instance overview. Promote and demote admins with the CLI on the server." />
      <nav aria-label="Admin sections" className="flex flex-wrap gap-2">
        {[
          ["Users", "/admin/users"],
          ["Workspaces", "/admin/workspaces"],
          ["Health", "/admin/health"],
          ["Announcements", "/admin/announcements"],
        ].map(([label, href]) => (
          <Link key={href} href={href} className="rounded-lg border border-border bg-card px-3 py-1.5 text-sm hover:bg-accent">
            {label}
          </Link>
        ))}
      </nav>
      <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
        <h2 className="text-base font-semibold">Workspaces ({allWorkspaces.length})</h2>
        {allWorkspaces.length === 0 ? (
          <p className="text-sm text-muted-foreground">None yet. Create one with cli.js on the server.</p>
        ) : (
          <ul className="divide-y divide-border">
            {allWorkspaces.map((workspace) => (
              <li key={workspace.id} className="flex h-8 items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{workspace.name}</span>
                <Link className="font-mono text-xs text-muted-foreground hover:underline" href={`/w/${workspace.slug}`}>
                  {workspace.slug}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
        <h2 className="text-base font-semibold">Users ({allUsers.length})</h2>
        <ul className="divide-y divide-border">
          {allUsers.map((user) => (
            <li key={user.id} className="flex h-8 items-center gap-3 text-sm">
              <span className="min-w-0 flex-1 truncate">{user.name}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{user.email}</span>
              <span className="w-24 text-right text-xs text-muted-foreground">
                {user.systemRole === "admin" ? "System admin" : "User"}
                {user.deactivated ? " · deactivated" : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
        <h2 className="text-base font-semibold">Admin audit</h2>
        {audit.length === 0 ? (
          <p className="text-sm text-muted-foreground">No admin actions recorded yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {audit.map((entry) => (
              <li key={entry.id} className="flex h-8 items-center gap-3 text-sm">
                <span className="font-mono text-xs">{entry.action}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{entry.targetType}</span>
                <span className="text-xs text-muted-foreground">{formatDateTime(entry.createdAt.toISOString())}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
