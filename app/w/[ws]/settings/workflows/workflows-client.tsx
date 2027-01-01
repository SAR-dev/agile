"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createWorkflowAction, deleteWorkflowAction } from "@/app/actions/workflows";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { WorkflowView } from "@/lib/workspaces/workflows";
import type { Person } from "./condition-dialog";
import type { StatusOption } from "./status-rows";
import { WorkflowEditor } from "./workflow-editor";

export type WorkflowsClientProps = {
  workspaceId: string;
  workspaceSlug: string;
  workflows: WorkflowView[];
  /** Active statuses in the Statuses page order. */
  statuses: StatusOption[];
  projects: { id: string; key: string; name: string }[];
  types: { id: string; name: string }[];
  people: Person[];
  canManage: boolean;
};

export function WorkflowsClient(props: WorkflowsClientProps) {
  const { workspaceId, workflows, statuses, canManage } = props;
  const t = useTranslations("workflows");
  const router = useRouter();
  const [selectedId, setSelectedId] = React.useState(workflows[0]?.id ?? "");
  const [newName, setNewName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const selected = workflows.find((workflow) => workflow.id === selectedId) ?? workflows[0];

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await createWorkflowAction({
      workspaceId,
      workflow: {
        name: newName.trim(),
        statusIds: statuses.map((status) => status.id),
        transitions: statuses.map((status) => ({ toStatusId: status.id })),
      },
    });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    setNewName("");
    setSelectedId(result.data.id);
    toast.success(t("created"));
    router.refresh();
  };

  const remove = async (id: string) => {
    setBusy(true);
    const result = await deleteWorkflowAction({ workspaceId, id });
    setBusy(false);
    if (!result.ok) return void toast.error(result.error.message);
    setSelectedId("");
    toast.success(t("deleted"));
    router.refresh();
  };

  return (
    <>
      <section className="flex flex-wrap items-end gap-4 rounded-lg border border-border bg-card p-4">
        <div className="grid w-full max-w-xs gap-1.5">
          <Label htmlFor="workflow-select">{t("workflow")}</Label>
          <Select value={selected?.id ?? ""} onValueChange={setSelectedId}>
            <SelectTrigger id="workflow-select" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {workflows.map((workflow) => (
                <SelectItem key={workflow.id} value={workflow.id}>
                  {workflow.isDefault ? t("defaultName", { name: workflow.name }) : workflow.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {canManage ? (
          <form className="flex w-full max-w-sm items-end gap-2" onSubmit={(event) => void create(event)}>
            <div className="grid min-w-0 flex-1 gap-1.5">
              <Label htmlFor="workflow-new">{t("newName")}</Label>
              <Input id="workflow-new" value={newName} maxLength={80} onChange={(event) => setNewName(event.target.value)} />
            </div>
            <Button type="submit" variant="secondary" disabled={busy || !newName.trim()}>
              {t("create")}
            </Button>
          </form>
        ) : null}
      </section>
      {selected ? (
        // Saved contents in the key: a save or a change elsewhere starts the editor from what is stored.
        <WorkflowEditor
          key={JSON.stringify([selected.id, selected.name, selected.statusIds, selected.transitions])}
          {...props}
          workflow={selected}
          deleting={busy}
          onDelete={() => void remove(selected.id)}
        />
      ) : null}
    </>
  );
}
