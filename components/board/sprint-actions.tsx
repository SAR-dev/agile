"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { completeSprintAction } from "@/app/actions/sprints";
import { type CompleteSprintChoice, CompleteSprintDialog } from "@/components/board/complete-sprint-dialog";

type SprintOption = { id: string; name: string; state: "planned" | "active" | "completed" };

type SprintActionsProps = {
  workspaceId: string;
  projectKey: string;
  /** Sprints that are not completed yet. */
  sprints: SprintOption[];
  /** How many tickets in the active sprint are not done yet. */
  incompleteCount?: number;
  /** Disables completing, e.g. while moves are unsaved. */
  locked?: boolean;
};

/**
 * Completing the active sprint (moving unfinished tickets to the backlog, another
 * sprint or a new one), shared by the board and backlog headers. Sprints are
 * created and started from the Sprints page.
 */
export function SprintActions({ workspaceId, projectKey, sprints, incompleteCount = 0, locked = false }: SprintActionsProps) {
  const router = useRouter();
  const t = useTranslations("board");
  const terr = useTranslations("errors");
  const active = sprints.find((sprint) => sprint.state === "active") ?? null;
  const planned = sprints.filter((sprint) => sprint.state === "planned");

  const refresh = () => router.refresh();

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

  if (!active) return null;

  return (
    <fieldset disabled={locked} className="contents">
      <CompleteSprintDialog
        sprintName={active.name}
        incompleteCount={incompleteCount}
        availableSprints={planned}
        onComplete={(choice) => complete(choice)}
      />
    </fieldset>
  );
}
