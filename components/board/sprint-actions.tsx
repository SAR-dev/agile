"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { completeSprintAction, createSprintAction, startSprintAction } from "@/app/actions/sprints";
import { type CompleteSprintChoice, CompleteSprintDialog } from "@/components/board/complete-sprint-dialog";
import { type SprintFormData, StartSprintDialog } from "@/components/board/start-sprint-dialog";
import { Button } from "@/components/ui/button";

type SprintOption = { id: string; name: string; state: "planned" | "active" | "completed" };

type SprintActionsProps = {
  workspaceId: string;
  projectKey: string;
  /** Sprints that are not completed yet. */
  sprints: SprintOption[];
  /** How many tickets in the active sprint are not done yet. */
  incompleteCount?: number;
  /** Disables starting and completing, e.g. while moves are unsaved. */
  locked?: boolean;
};

/**
 * The whole sprint cycle in one place: plan a sprint, start the planned one, and
 * complete the active one (moving unfinished tickets to the backlog, another sprint
 * or a new one). Used by the board header and the backlog header so both offer the
 * same state.
 */
export function SprintActions({ workspaceId, projectKey, sprints, incompleteCount = 0, locked = false }: SprintActionsProps) {
  const router = useRouter();
  const t = useTranslations("board");
  const terr = useTranslations("errors");
  const [busy, setBusy] = React.useState(false);
  const active = sprints.find((sprint) => sprint.state === "active") ?? null;
  const planned = sprints.filter((sprint) => sprint.state === "planned");

  const refresh = () => router.refresh();

  const create = async (data: SprintFormData) => {
    try {
      const result = await createSprintAction({ workspaceId, projectKey, ...data });
      if (!result.ok) {
        if (!result.error.fields) toast.error(result.error.message);
        return { ok: false, fields: result.error.fields };
      }
      toast.success(t("sprintPlanned", { name: result.data.name }));
      refresh();
      return { ok: true };
    } catch {
      toast.error(terr("unexpected"));
      return { ok: false, fields: undefined };
    }
  };

  const start = async () => {
    const target = planned[0];
    if (!target || busy) return;
    setBusy(true);
    try {
      const result = await startSprintAction({ workspaceId, projectKey, sprintId: target.id });
      if (!result.ok) return toast.error(result.error.message);
      toast.success(t("sprintStarted", { name: target.name }));
      refresh();
    } catch {
      toast.error(terr("unexpected"));
    } finally {
      setBusy(false);
    }
  };

  const complete = async (choice: CompleteSprintChoice): Promise<boolean> => {
    if (!active) return false;
    try {
      const result = await completeSprintAction({ workspaceId, projectKey, sprintId: active.id, ...choice });
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      const { completed, moved } = result.data;
      toast.success(t("sprintCompleted", { name: active.name, completed, moved }));
      refresh();
      return true;
    } catch {
      toast.error(terr("unexpected"));
      return false;
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <fieldset disabled={locked} className="contents">
        {active ? (
          <CompleteSprintDialog
            sprintName={active.name}
            incompleteCount={incompleteCount}
            availableSprints={planned}
            onComplete={(choice) => complete(choice)}
          />
        ) : planned.length > 0 ? (
          <Button type="button" variant="secondary" disabled={busy} aria-busy={busy || undefined} onClick={() => void start()}>
            {t("startSprintNamed", { name: planned[0].name })}
          </Button>
        ) : null}
      </fieldset>
      <StartSprintDialog
        title={t("createSprint")}
        trigger={
          <Button type="button" variant={active || planned.length > 0 ? "ghost" : "secondary"}>
            {t("createSprint")}
          </Button>
        }
        onStart={(data) => create(data)}
      />
    </div>
  );
}
