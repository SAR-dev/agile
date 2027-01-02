"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { assignWorkflowAction, previewAssignmentAction } from "@/app/actions/workflows";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusMappingDialog } from "@/components/workflows/status-mapping-dialog";
import type { WorkflowImpact } from "@/lib/workspaces/workflow-mapping";

const INHERIT = "inherit";

type Choice = { typeId: string | null; workflowId: string | null };

/** Which workflow the project uses, overall and per ticket type. */
export function ProjectWorkflowSection({
  workspaceId,
  workspaceSlug,
  projectId,
  workflows,
  types,
  statuses,
  assignments,
  canManage,
}: {
  workspaceId: string;
  workspaceSlug: string;
  projectId: string;
  workflows: { id: string; name: string }[];
  types: { id: string; name: string }[];
  statuses: { id: string; name: string }[];
  /** This project's saved choices. */
  assignments: Choice[];
  canManage: boolean;
}) {
  const t = useTranslations("workflows");
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [pending, setPending] = React.useState<(Choice & { impact: WorkflowImpact }) | null>(null);

  const store = async (choice: Choice, mapping?: Record<string, string>) => {
    setBusy(true);
    const result = await assignWorkflowAction({ workspaceId, projectId, ...choice, mapping });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    setPending(null);
    toast.success(t("assigned"));
    router.refresh();
  };

  const choose = async (choice: Choice) => {
    setBusy(true);
    const result = await previewAssignmentAction({ workspaceId, projectId, ...choice });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    if (result.data.stranded.length > 0) setPending({ ...choice, impact: result.data });
    else await store(choice);
  };

  const rows = [{ id: null, name: t("allTypes") }, ...types];

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
      <div>
        <h2 className="text-base font-semibold">{t("projectTitle")}</h2>
        <p className="text-xs text-muted-foreground">{t(canManage ? "projectHint" : "projectReadOnly")}</p>
        <Link className="text-xs text-primary hover:underline" href={`/w/${workspaceSlug}/settings/workflows`}>
          {t("manageLink")}
        </Link>
      </div>
      {rows.map((row) => {
        const id = `workflow-for-${row.id ?? "all"}`;
        const value = assignments.find((item) => item.typeId === row.id)?.workflowId ?? INHERIT;
        return (
          <div key={id} className="grid max-w-xs gap-1.5">
            <Label htmlFor={id}>{row.name}</Label>
            <Select
              value={value}
              disabled={!canManage || busy}
              onValueChange={(next) => void choose({ typeId: row.id, workflowId: next === INHERIT ? null : next })}
            >
              <SelectTrigger id={id} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={INHERIT}>{t(row.id === null ? "inheritDefault" : "inheritProject")}</SelectItem>
                {workflows.map((workflow) => (
                  <SelectItem key={workflow.id} value={workflow.id}>
                    {workflow.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        );
      })}
      {pending ? (
        <StatusMappingDialog
          impact={pending.impact}
          statuses={statuses}
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={(mapping) => void store({ typeId: pending.typeId, workflowId: pending.workflowId }, mapping)}
        />
      ) : null}
    </section>
  );
}
