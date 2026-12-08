import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { isSystemAdmin } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

/** Workspace picker. Workspaces are created by the CLI, so there is no create action. */
export const instant = false;

export default async function WorkspacePickerPage() {
  const ctx = await getCtx();
  const workspaces = ctx ? await workspaceService.listForUser(ctx) : [];
  const admin = Boolean(ctx && isSystemAdmin(ctx));

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-4 p-5">
      <PageHeader title="Your workspaces" meta={admin ? "System admin: all workspaces" : "Choose a workspace to continue"} />
      {admin ? (
        <Button asChild variant="secondary">
          <Link href="/admin">
            System admin overview <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Button>
      ) : null}
      {!ctx ? (
        <EmptyState
          title="Sign in to see your workspaces"
          action={
            <Button asChild>
              <Link href="/login">Sign in</Link>
            </Button>
          }
        />
      ) : workspaces.length === 0 ? (
        <EmptyState title="You're not a member of any workspace. Ask an owner for an invite." />
      ) : (
        <div className="flex flex-col gap-2">
          {workspaces.map((workspace) => (
            <Link
              key={workspace.id}
              href={`/w/${workspace.slug}`}
              className="flex h-14 items-center gap-3 rounded-lg border border-border bg-card px-3 transition-colors hover:bg-accent"
            >
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-semibold text-primary-foreground"
              >
                {initials(workspace.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{workspace.name}</span>
                <span className="block truncate font-mono text-xs text-muted-foreground">{workspace.slug}</span>
              </span>
              <Lozenge tone="neutral" className="capitalize">
                {admin ? "System admin" : workspace.role}
              </Lozenge>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
