import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { isSystemAdmin } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { WorkspaceList } from "./workspace-list";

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
        <WorkspaceList
          admin={admin}
          workspaces={workspaces.map((workspace) => ({
            id: workspace.id,
            slug: workspace.slug,
            name: workspace.name,
            role: workspace.role === "owner" ? "owner" : "member",
          }))}
        />
      )}
    </main>
  );
}
