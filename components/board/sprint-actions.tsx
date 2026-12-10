"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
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
  /** How many issues in the active sprint are not done yet. */
  incompleteCount?: number;
};

/**
 * The whole sprint cycle in one place: plan a sprint, start the planned one, and
 * complete the active one (moving unfinished issues to the backlog, another sprint
 * or a new one). Used by the board header and the backlog header so both offer the
 * same state.
 */
export function SprintActions({ workspaceId, projectKey, sprints, incompleteCount = 0 }: SprintActionsProps) {
  const router = useRouter();
  const t = useTranslations("board");
  const active = sprints.find((sprint) => sprint.state === "active") ?? null;
  const planned = sprints.filter((sprint) => sprint.state === "planned");

  const refresh = () => router.refresh();

  const create = async (data: SprintFormData) => {
    const result = await createSprintAction({ workspaceId, projectKey, ...data });
    if (!result.ok) return toast.error(result.error.message);
    toast.success(t("sprintPlanned", { name: result.data.name }));
    refresh();
  };

  const start = async () => {
    const target = planned[0];
    if (!target) return;
    const result = await startSprintAction({ workspaceId, projectKey, sprintId: target.id });
    if (!result.ok) return toast.error(result.error.message);
    toast.success(t("sprintStarted", { name: target.name }));
    refresh();
  };

  const complete = async (choice: CompleteSprintChoice) => {
    if (!active) return;
    const result = await completeSprintAction({ workspaceId, projectKey, sprintId: active.id, ...choice });
    if (!result.ok) return toast.error(result.error.message);
    const { completed, moved } = result.data;
    toast.success(t("sprintCompleted", { name: active.name, completed, moved }));
    refresh();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {active ? (
        <CompleteSprintDialog
          sprintName={active.name}
          incompleteCount={incompleteCount}
          availableSprints={planned}
          onComplete={(choice) => void complete(choice)}
        />
      ) : planned.length > 0 ? (
        <Button type="button" variant="secondary" onClick={() => void start()}>
          {t("startSprintNamed", { name: planned[0].name })}
        </Button>
      ) : null}
      <StartSprintDialog
        title={t("createSprint")}
        trigger={
          <Button type="button" variant={active || planned.length > 0 ? "ghost" : "secondary"}>
            {t("createSprint")}
          </Button>
        }
        onStart={(data) => void create(data)}
      />
    </div>
  );
}
