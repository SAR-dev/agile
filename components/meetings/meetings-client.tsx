"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createMeetingAction } from "@/app/actions/meetings";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/ui/multi-select";
import { formatDate } from "@/lib/format/date";
import type { MeetingListItemView } from "@/lib/meetings/types";

type Props = {
  ws: string;
  workspaceId: string;
  projectKey: string;
  meetings: MeetingListItemView[];
  /** Spaces the viewer can create pages in (for the agenda page). */
  spaces: { key: string; name: string }[];
  members: { id: string; name: string }[];
  canCreate: boolean;
};

/** Meeting list for one project, with the create dialog (agenda page auto-created in the chosen space). */
export function MeetingsClient({ ws, workspaceId, projectKey, meetings, spaces, members, canCreate }: Props) {
  const t = useTranslations("meetings");
  const tc = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [date, setDate] = React.useState("");
  const [spaceKey, setSpaceKey] = React.useState(spaces[0]?.key ?? "");
  const [attendeeIds, setAttendeeIds] = React.useState<string[]>([]);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (open && !spaceKey) setSpaceKey(spaces[0]?.key ?? "");
  }, [open, spaceKey, spaces]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !title.trim() || !date || !spaceKey) return;
    setBusy(true);
    try {
      const result = await createMeetingAction({ workspaceId, projectKey, spaceKey, title: title.trim(), meetingDate: date, attendeeIds });
      if (!result.ok) {
        toast.error(result.error.message);
        return;
      }
      toast.success(t("created"));
      setOpen(false);
      setTitle("");
      setDate("");
      setAttendeeIds([]);
      router.push(`/w/${ws}/p/${projectKey}/meetings/${result.data.id}`);
    } catch {
      toast.error(t("createFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3" data-slot="meetings-list-page">
      <div className="flex items-center gap-2">
        <span className="flex-1" />
        {canCreate ? (
          <Button type="button" size="sm" onClick={() => setOpen(true)}>
            {t("new")}
          </Button>
        ) : null}
      </div>
      {meetings.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card" data-slot="meeting-list">
          {meetings.map((meeting) => (
            <li key={meeting.id}>
              <Link
                href={`/w/${ws}/p/${projectKey}/meetings/${meeting.id}`}
                className="flex min-h-9 flex-wrap items-center gap-2 px-3 py-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{meeting.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{formatDate(meeting.meetingDate, locale)}</span>
                <span className="flex shrink-0 items-center gap-1" title={t("attendees")}>
                  {meeting.attendees.slice(0, 4).map((person) => (
                    <UserAvatar key={person.id} id={person.id} name={person.name} className="size-6" />
                  ))}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {meeting.actionItemCount > 0
                    ? t("openActionItems", { open: meeting.openActionItemCount, total: meeting.actionItemCount })
                    : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-slot="meeting-create-dialog">
          <DialogHeader>
            <DialogTitle>{t("new")}</DialogTitle>
            <DialogDescription>{t("createHint")}</DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-title">{t("title")}</Label>
              <Input id="meeting-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-date">{t("date")}</Label>
              <Input id="meeting-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="meeting-space">{t("space")}</Label>
              <select
                id="meeting-space"
                value={spaceKey}
                onChange={(e) => setSpaceKey(e.target.value)}
                className="h-8 w-full rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {spaces.map((space) => (
                  <option key={space.key} value={space.key}>
                    {space.name} ({space.key})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label>{t("attendees")}</Label>
              <MultiSelect
                options={members.map((member) => ({ value: member.id, label: member.name }))}
                values={attendeeIds}
                onValuesChange={setAttendeeIds}
                placeholder={t("attendeesPlaceholder")}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
                {tc("cancel")}
              </Button>
              <Button type="submit" disabled={busy || !title.trim() || !date || !spaceKey} aria-busy={busy || undefined}>
                {t("create")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
