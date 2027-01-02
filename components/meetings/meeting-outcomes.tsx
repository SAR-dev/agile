"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { updateMeetingAction } from "@/app/actions/meetings";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { MeetingDetailView } from "@/lib/meetings/types";
import { showActionError, useBeforeUnload } from "./meeting-hooks";

/**
 * Outcomes as a reading block with an inline edit for people who can change
 * them. The save marker comes from the page, so it never trusts a background
 * refresh.
 */ import { RowActionsMenu } from "./row-actions-menu";

export function MeetingOutcomes({
  workspaceId,
  meeting,
  editable,
  marker,
  onMarker,
}: {
  workspaceId: string;
  meeting: MeetingDetailView;
  editable: boolean;
  marker: string;
  onMarker: (updatedAt: string) => void;
}) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [editing, setEditing] = React.useState(false);
  const areaRef = React.useRef<HTMLTextAreaElement>(null);
  // Opening the editor puts the caret in the text, so a keyboard user can type at once.
  React.useEffect(() => {
    if (editing) areaRef.current?.focus();
  }, [editing]);
  const [outcomes, setOutcomes] = React.useState(meeting.outcomes ?? "");
  const outcomesDirty = outcomes !== (meeting.outcomes ?? "");
  const [savingOutcomes, setSavingOutcomes] = React.useState(false);
  useBeforeUnload(editing && outcomesDirty);

  const saveOutcomes = async () => {
    if (savingOutcomes) return;
    setSavingOutcomes(true);
    try {
      const result = await updateMeetingAction({
        workspaceId,
        meetingId: meeting.id,
        outcomes: outcomes.trim() ? outcomes : null,
        expectedUpdatedAt: marker,
      });
      if (!result.ok) {
        showActionError(result.error, { conflict: t("conflict"), reload: t("reload") });
        return;
      }
      onMarker(result.data.updatedAt);
      setEditing(false);
      toast.success(t("outcomesSaved"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSavingOutcomes(false);
    }
  };

  return (
    <section aria-label={t("outcomes")} className="rounded-lg border border-border bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("outcomes")}</h3>
        {editable && !editing ? (
          <RowActionsMenu
            label={t("actionsFor", { name: t("outcomes") })}
            groups={[{ items: [{ label: t("editOutcomes"), icon: Pencil, onSelect: () => setEditing(true), opensEditor: true }] }]}
          />
        ) : null}
      </div>
      {editable && editing ? (
        <div className="mt-2 flex flex-col gap-2">
          <Label htmlFor="meeting-outcomes" className="sr-only">
            {t("outcomes")}
          </Label>
          <textarea
            ref={areaRef}
            id="meeting-outcomes"
            value={outcomes}
            onChange={(e) => setOutcomes(e.target.value)}
            rows={5}
            maxLength={10000}
            placeholder={t("outcomesPlaceholder")}
            className="w-full rounded-lg border border-border bg-card px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <div className="flex items-center gap-2">
            {outcomesDirty ? <span className="text-xs text-muted-foreground">{t("unsavedChanges")}</span> : null}
            <span className="flex-1" />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={savingOutcomes}
              onClick={() => {
                setOutcomes(meeting.outcomes ?? "");
                setEditing(false);
              }}
            >
              {t("cancelEdit")}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingOutcomes || !outcomesDirty}
              aria-busy={savingOutcomes || undefined}
              onClick={() => void saveOutcomes()}
            >
              {t("saveOutcomes")}
            </Button>
          </div>
        </div>
      ) : meeting.outcomes ? (
        <p className="mt-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{meeting.outcomes}</p>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{t("noOutcomes")}</p>
      )}
    </section>
  );
}
