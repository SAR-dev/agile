import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Lozenge } from "@/components/ui/lozenge";
import { mockApi } from "@/lib/mock/api";

/** Workspace picker. Workspaces are created by the server admin, so there is no create action. */
export default async function WorkspacePickerPage() {
  const workspaces = await mockApi.workspaces();

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col gap-4 p-6">
      <PageHeader title="Your workspaces" meta={workspaces.length === 1 ? undefined : "Choose a workspace to continue"} />
      {workspaces.length === 0 ? (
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
                {workspace.initials}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{workspace.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{workspace.description}</span>
              </span>
              <Lozenge tone="neutral" className="capitalize">
                {workspace.role}
              </Lozenge>
              <span className="shrink-0 text-xs text-muted-foreground">
                {workspace.memberCount} {workspace.memberCount === 1 ? "member" : "members"}
              </span>
              <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
