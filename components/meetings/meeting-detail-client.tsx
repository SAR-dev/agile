"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { addActionItemAction, createIssueFromActionItemAction, updateMeetingAction } from "@/app/actions/meetings";
import { IssueChip } from "@/components/issues/issue-chip";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { formatDate } from "@/lib/format/date";
import type { MeetingDetailView } from "@/lib/meetings/types";

type Props = {
  ws: string;
  workspaceId: string;
  meeting: MeetingDetailView;
  canEdit: boolean;
};

/** Meeting detail: agenda link, editable outcomes, attendees, and action items with one-click issue creation. */
export function MeetingDetailClient({ ws, workspaceId, meeting, canEdit }: Props) {
  const t = useTranslations("meetings");
  const locale = useLocale();
  const router = useRouter();
  const [outcomes, setOutcomes] = React.useState(meeting.outcomes ?? "");
  const [savingOutcomes, setSavingOutcomes] = React.useState(false);
  const [newItem, setNewItem] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [creatingId, setCreatingId] = React.useState<string | null>(null);

  const saveOutcomes = async () => {
    if (savingOutcomes) return;
    setSavingOutcomes(true);
    try {
      const result = await updateMeetingAction({ workspaceId, meetingId: meeting.id, outcomes: outcomes.trim() ? outcomes : null });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("outcomesSaved"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setSavingOutcomes(false);
    }
  };

  const addItem = async (event: React.FormEvent) => {
    event.preventDefault();
    if (adding || !newItem.trim()) return;
    setAdding(true);
    try {
      const result = await addActionItemAction({ workspaceId, meetingId: meeting.id, label: newItem.trim() });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      setNewItem("");
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setAdding(false);
    }
  };

  const createIssue = async (actionItemId: string) => {
    if (creatingId) return;
    setCreatingId(actionItemId);
    try {
      const result = await createIssueFromActionItemAction({ workspaceId, meetingId: meeting.id, actionItemId });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("issueCreated"));
      router.refresh();
    } catch {
      toast.error(t("saveFailed"));
    } finally {
      setCreatingId(null);
    }
  };

  const agendaHref = meeting.agenda ? `/w/${ws}/wiki/${meeting.agenda.spaceKey}/${meeting.agenda.pageId}` : null;

  return (
    <div className="flex flex-col gap-4" data-slot="meeting-detail-page">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold">{meeting.title}</h2>
        <span className="text-xs text-muted-foreground">{formatDate(meeting.meetingDate, locale)}</span>
        <span className="flex-1" />
        <span className="text-xs text-muted-foreground">{t("createdBy", { name: meeting.createdBy.name })}</span>
      </div>

      <section aria-label={t("attendees")} className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("attendees")}</span>
        {meeting.attendees.length === 0 ? (
          <span className="text-sm text-muted-foreground">{t("noAttendees")}</span>
        ) : (
          meeting.attendees.map((person) => (
            <span key={person.id} className="flex items-center gap-1.5 text-sm">
              <UserAvatar id={person.id} name={person.name} className="size-6" />
              {person.name}
            </span>
          ))
        )}
      </section>

      <section aria-label={t("agenda")} className="rounded-lg border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("agenda")}</h3>
          <span className="flex-1" />
          {agendaHref ? (
            <>
              <Button asChild variant="secondary" size="sm">
                <Link href={agendaHref}>{t("openAgenda")}</Link>
              </Button>
              {meeting.agenda?.canEdit ? (
                <Button asChild variant="secondary" size="sm">
                  <Link href={`${agendaHref}/edit`}>{t("editAgenda")}</Link>
                </Button>
              ) : null}
            </>
          ) : null}
        </div>
        {meeting.agenda ? (
          <p className="mt-2 text-sm font-medium">{meeting.agenda.title}</p>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t("agendaUnavailable")}</p>
        )}
      </section>

      <section aria-label={t("outcomes")} className="rounded-lg border border-border bg-card p-3">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("outcomes")}</h3>
        {canEdit ? (
          <div className="mt-2 flex flex-col gap-2">
            <Label htmlFor="meeting-outcomes" className="sr-only">
              {t("outcomes")}
            </Label>
            <textarea
              id="meeting-outcomes"
              value={outcomes}
              onChange={(e) => setOutcomes(e.target.value)}
              rows={5}
              maxLength={10000}
              placeholder={t("outcomesPlaceholder")}
              className="w-full rounded-lg border border-border bg-card px-2 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                disabled={savingOutcomes}
                aria-busy={savingOutcomes || undefined}
                onClick={() => void saveOutcomes()}
              >
                {t("saveOutcomes")}
              </Button>
            </div>
          </div>
        ) : meeting.outcomes ? (
          <p className="mt-2 text-sm whitespace-pre-wrap">{meeting.outcomes}</p>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{t("noOutcomes")}</p>
        )}
      </section>

      <section aria-label={t("actionItems")} className="rounded-lg border border-border bg-card p-3">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t("actionItems")}</h3>
        {meeting.actionItems.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{t("noActionItems")}</p>
        ) : (
          <ul className="mt-1 divide-y divide-border">
            {meeting.actionItems.map((item) => (
              <li key={item.id} className="flex min-h-8 flex-wrap items-center gap-2 py-1" data-slot="action-item-row">
                <span className="min-w-0 flex-1 text-sm">{item.label}</span>
                {item.issue ? (
                  <>
                    <Lozenge tone="done">{t("actionCreated")}</Lozenge>
                    <IssueChip
                      projectKey={item.issue.projectKey}
                      number={item.issue.number}
                      title={item.issue.title}
                      category={item.issue.category}
                    />
                  </>
                ) : canEdit ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={creatingId !== null}
                    aria-busy={creatingId === item.id || undefined}
                    onClick={() => void createIssue(item.id)}
                  >
                    {t("createIssue")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {canEdit ? (
          <form onSubmit={addItem} className="mt-3 flex items-center gap-2">
            <Label htmlFor="action-item-label" className="sr-only">
              {t("newActionItem")}
            </Label>
            <Input
              id="action-item-label"
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              placeholder={t("newActionItem")}
              maxLength={255}
              className="flex-1"
            />
            <Button type="submit" variant="secondary" size="sm" disabled={adding || !newItem.trim()} aria-busy={adding || undefined}>
              {t("addItem")}
            </Button>
          </form>
        ) : null}
      </section>
    </div>
  );
}
