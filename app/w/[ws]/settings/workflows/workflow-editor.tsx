"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { previewWorkflowUpdateAction, updateWorkflowAction } from "@/app/actions/workflows";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusMappingDialog } from "@/components/workflows/status-mapping-dialog";
import { addStatus, type WorkflowDraft } from "@/lib/workspaces/workflow-draft";
import type { WorkflowImpact } from "@/lib/workspaces/workflow-mapping";
import type { WorkflowView } from "@/lib/workspaces/workflows";
import { StatusRows } from "./status-rows";
import { TransitionRows } from "./transition-rows";
import type { WorkflowsClientProps } from "./workflows-client";

export function WorkflowEditor({
  workspaceId,
  workspaceSlug,
  workflow,
  statuses,
  projects,
  types,
  people,
  canManage,
  deleting,
  onDelete,
}: WorkflowsClientProps & { workflow: WorkflowView; deleting: boolean; onDelete: () => void }) {
  const t = useTranslations("workflows");
  const router = useRouter();
  const saved: WorkflowDraft = { name: workflow.name, statusIds: workflow.statusIds, transitions: [...workflow.transitions] };
  const [draft, setDraft] = React.useState(saved);
  const [busy, setBusy] = React.useState(false);
  const [impact, setImpact] = React.useState<WorkflowImpact | null>(null);
  const disabled = !canManage || busy || deleting;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  const used = workflow.followsStatusOrder
    ? statuses.filter((status) => draft.statusIds.includes(status.id))
    : draft.statusIds.flatMap((id) => statuses.find((status) => status.id === id) ?? []);
  const unused = statuses.filter((status) => !draft.statusIds.includes(status.id));

  const store = async (mapping?: Record<string, string>) => {
    setBusy(true);
    const result = await updateWorkflowAction({ workspaceId, id: workflow.id, workflow: draft, mapping });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    setImpact(null);
    toast.success(t("saved"));
    router.refresh();
  };

  const save = async () => {
    setBusy(true);
    const result = await previewWorkflowUpdateAction({ workspaceId, id: workflow.id, workflow: draft });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    if (result.data.stranded.length > 0) setImpact(result.data);
    else await store();
  };

  const usage = projects.flatMap((project) => {
    const own = workflow.assignments.filter((item) => item.projectId === project.id);
    const scopes = own.map((item) => (item.typeId === null ? t("allTypes") : (types.find((type) => type.id === item.typeId)?.name ?? "")));
    return own.length > 0 ? [{ ...project, scopes: scopes.filter(Boolean).join(", ") }] : [];
  });

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4">
      <div className="grid max-w-xs gap-1.5">
        <Label htmlFor="workflow-name">{t("name")}</Label>
        <Input
          id="workflow-name"
          value={draft.name}
          maxLength={80}
          disabled={disabled}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>

      <div className="flex flex-col gap-1 text-sm">
        <p className="text-muted-foreground">{workflow.isDefault ? t("defaultHint") : t("usageHint")}</p>
        {usage.map((project) => (
          <p key={project.id}>
            <Link className="text-primary hover:underline" href={`/w/${workspaceSlug}/p/${project.key}/settings?tab=workflow`}>
              {project.name}
            </Link>
            <span className="text-muted-foreground"> ({project.scopes})</span>
          </p>
        ))}
        {!workflow.isDefault && usage.length === 0 ? <p className="text-muted-foreground">{t("unused")}</p> : null}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-base font-semibold">{t("statusesTitle")}</h3>
        {workflow.followsStatusOrder ? <p className="text-xs text-muted-foreground">{t("orderHint")}</p> : null}
        <StatusRows
          draft={draft}
          statuses={used}
          canReorder={canManage && !workflow.followsStatusOrder}
          canRemove={canManage && !workflow.isDefault}
          disabled={disabled}
          onChange={setDraft}
        />
        {canManage && unused.length > 0 ? (
          <Select value="" onValueChange={(id) => setDraft(addStatus(draft, id))} disabled={disabled}>
            <SelectTrigger aria-label={t("addStatus")} className="w-full max-w-xs">
              <SelectValue placeholder={t("addStatus")} />
            </SelectTrigger>
            <SelectContent>
              {unused.map((status) => (
                <SelectItem key={status.id} value={status.id}>
                  {status.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-base font-semibold">{t("transitionsTitle")}</h3>
        <TransitionRows draft={draft} statuses={used} people={people} disabled={disabled} onChange={setDraft} />
      </div>

      {canManage ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={disabled || !dirty || !draft.name.trim()} onClick={() => void save()}>
            {t("save")}
          </Button>
          <Button type="button" variant="ghost" disabled={disabled || !dirty} onClick={() => setDraft(saved)}>
            {t("discard")}
          </Button>
          {!workflow.isDefault ? (
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {usage.length > 0 ? <span className="text-xs text-muted-foreground">{t("deleteBlocked")}</span> : null}
              <Button type="button" variant="destructive" size="sm" disabled={disabled || usage.length > 0} onClick={onDelete}>
                {t("delete")}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {impact ? (
        <StatusMappingDialog
          impact={impact}
          statuses={statuses}
          busy={busy}
          onCancel={() => setImpact(null)}
          onConfirm={(mapping) => void store(mapping)}
        />
      ) : null}
    </section>
  );
}
