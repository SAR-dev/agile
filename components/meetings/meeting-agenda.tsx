"use client";

import { Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { recreateAgendaAction } from "@/app/actions/meetings";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { MeetingDetailView } from "@/lib/meetings/types";

/** Agenda link, restricted/missing states, and recreating a missing agenda in a chosen space. */ import { RowActionsMenu } from "./row-actions-menu";

export function MeetingAgenda({
  ws,
  workspaceId,
  meeting,
  editable,
  spaces,
}: {
  ws: string;
  workspaceId: string;
  meeting: MeetingDetailView;
  editable: boolean;
  /** Spaces the viewer can create pages in (for agenda recreation). */
  spaces: { key: string; name: string }[];
}) {
  const t = useTranslations("meetings");
  const router = useRouter();
  const [recreateSpace, setRecreateSpace] = React.useState(spaces[0]?.key ?? "");
  const [recreating, setRecreating] = React.useState(false);

  const recreateAgenda = async () => {
    if (recreating || !recreateSpace) return;
    setRecreating(true);
    try {
      const result = await recreateAgendaAction({ workspaceId, meetingId: meeting.id, spaceKey: recreateSpace });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("meetingUpdated"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setRecreating(false);
    }
  };

  const agendaHref = meeting.agenda ? `/w/${ws}/wiki/${meeting.agenda.spaceKey}/${meeting.agenda.pageId}` : null;

  return (
    <section aria-label={t("agenda")} className="rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("agenda")}</h3>
        <span className="flex-1" />
        {agendaHref ? (
          <>
            <Button asChild variant="secondary" size="sm">
              <Link href={agendaHref}>{t("openAgenda")}</Link>
            </Button>
            <RowActionsMenu
              label={t("actionsFor", { name: t("agenda") })}
              groups={[{ items: [meeting.agenda?.canEdit && { label: t("editAgenda"), icon: Pencil, href: `${agendaHref}/edit` }] }]}
            />
          </>
        ) : null}
      </div>
      {meeting.agendaState === "ok" && meeting.agenda ? (
        <p className="mt-2 text-sm font-medium">{meeting.agenda.title}</p>
      ) : meeting.agendaState === "restricted" ? (
        <p className="mt-2 text-sm text-muted-foreground">{t("agendaRestricted")}</p>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">{t("agendaMissing")}</p>
          {editable ? (
            spaces.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <Label htmlFor="meeting-recreate-space" className="sr-only">
                  {t("space")}
                </Label>
                <select
                  id="meeting-recreate-space"
                  value={recreateSpace}
                  onChange={(e) => setRecreateSpace(e.target.value)}
                  className="h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {spaces.map((space) => (
                    <option key={space.key} value={space.key}>
                      {space.name} ({space.key})
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={recreating}
                  aria-busy={recreating || undefined}
                  onClick={() => void recreateAgenda()}
                >
                  {t("recreateAgenda")}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{t("noEditableSpace")}</p>
            )
          ) : null}
        </div>
      )}
    </section>
  );
}
