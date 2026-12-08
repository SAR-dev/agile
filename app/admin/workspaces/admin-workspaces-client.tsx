"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { adminSetWorkspaceArchivedAction, adminSetWorkspaceQuotaAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Lozenge } from "@/components/ui/lozenge";
import { formatBytes } from "@/lib/format/bytes";

type Row = {
  id: string;
  slug: string;
  name: string;
  archived: boolean;
  quotaBytes: number | null;
  members: number;
  projects: number;
  issues: number;
  storageBytes: number;
};

export function AdminWorkspacesClient({ workspaces }: { workspaces: Row[] }) {
  const router = useRouter();
  const [quotas, setQuotas] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: boolean; error?: { message: string } }>, message: string) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error?.message ?? "Action failed");
      else {
        toast.success(message);
        router.refresh();
      }
    });
  }

  return (
    <div className="divide-y divide-border rounded-lg border border-border bg-card">
      {workspaces.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No workspaces yet.</p> : null}
      {workspaces.map((workspace) => (
        <div key={workspace.id} data-workspace-slug={workspace.slug} className="flex flex-col gap-2 p-3 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-medium">{workspace.name}</span>
              {workspace.archived ? <Lozenge tone="danger">Archived</Lozenge> : null}
            </div>
            <p className="truncate font-mono text-xs text-muted-foreground">
              {workspace.slug} · {workspace.members} members · {workspace.projects} projects · {workspace.issues} issues ·{" "}
              {formatBytes(workspace.storageBytes)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={`Attachment quota for ${workspace.name} in MB`}
              type="number"
              min={1}
              className="w-24"
              placeholder="MB"
              value={quotas[workspace.id] ?? (workspace.quotaBytes ? String(Math.round(workspace.quotaBytes / 1048576)) : "")}
              onChange={(event) => setQuotas((current) => ({ ...current, [workspace.id]: event.target.value }))}
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() => {
                const mb = Number(quotas[workspace.id]);
                run(
                  () => adminSetWorkspaceQuotaAction({ slug: workspace.slug, quotaBytes: mb > 0 ? mb * 1048576 : null }),
                  "Quota updated",
                );
              }}
            >
              Set quota
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pending}
              onClick={() =>
                run(
                  () => adminSetWorkspaceArchivedAction({ slug: workspace.slug, archived: !workspace.archived }),
                  workspace.archived ? "Workspace restored" : "Workspace archived",
                )
              }
            >
              {workspace.archived ? "Restore" : "Archive"}
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
