"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { IssueChip } from "@/components/issues/issue-chip";
import { MeetingAttachmentsView } from "@/components/meetings/meeting-attachments";
import { MeetingAttendeesCard } from "@/components/meetings/meeting-attendees-card";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import type { AttachmentView } from "@/lib/attachments/types";
import { DEMO_PEOPLE } from "./demo-issue-data";
import { Section } from "./section";

type ActionItem = { id: string; label: string; createdKey?: string; assignee?: string; due?: string };
type Meeting = {
  id: string;
  title: string;
  dateLabel: string;
  attendees: string[];
  agendaTitle: string;
  agenda: string[];
  outcomes: string[];
  actionItems: ActionItem[];
};

const INITIAL_MEETINGS: Meeting[] = [
  {
    id: "m1",
    title: "Sprint planning",
    dateLabel: "2026-12-16 · 10:00",
    attendees: ["Rafi Sayed", "Ana Novak", "Kenji Tanaka"],
    agendaTitle: "Sprint 24 planning",
    agenda: ["Review the login redirect loop (ENG-42)", "Agree owners for onboarding copy"],
    outcomes: ["ENG-42 moves to Ana this sprint", "Onboarding copy ships with v1.3"],
    actionItems: [
      { id: "a1", label: "Draft migration notes for the session fix", assignee: "Ana Novak", due: "2026-12-20" },
      { id: "a2", label: "Book design review for onboarding", createdKey: "ENG-106" },
    ],
  },
  {
    id: "m2",
    title: "Release check-in",
    dateLabel: "2026-12-12 · 15:00",
    attendees: ["Ana Novak", "Kenji Tanaka"],
    agendaTitle: "v1.3 release notes",
    agenda: ["Confirm the highlight list", "Tag the release candidate"],
    outcomes: [],
    actionItems: [{ id: "a3", label: "Write the v1.3 announcement post" }],
  },
];

const DEMO_UPLOADER = { id: "demo-rafi", name: "Rafi Sayed" };
const DEMO_SAMPLE_IMAGE = "/showcase/sample-upload.svg";

/** Files already on the meeting: a whiteboard photo and a document. */
const INITIAL_MEETING_FILES: AttachmentView[] = [
  {
    id: "mf1",
    name: "whiteboard.png",
    sizeBytes: 184320,
    mimeType: "image/png",
    kind: "image",
    downloadUrl: DEMO_SAMPLE_IMAGE,
    previewUrl: DEMO_SAMPLE_IMAGE,
    uploadedBy: DEMO_UPLOADER,
    createdAt: "2026-12-16T10:30:00.000Z",
  },
  {
    id: "mf2",
    name: "meeting-notes.pdf",
    sizeBytes: 57344,
    mimeType: "application/pdf",
    kind: "file",
    downloadUrl: "#",
    uploadedBy: DEMO_UPLOADER,
    createdAt: "2026-12-16T10:45:00.000Z",
  },
];

/** The attachments card with local state: one for people who can edit, one read-only (viewers and archived meetings). */
function MeetingAttachmentsDemo() {
  const t = useTranslations("showcase.wikiExtra");
  const [files, setFiles] = React.useState<AttachmentView[]>(INITIAL_MEETING_FILES);
  const addFiles = (picked: File[] | FileList) => {
    const added = Array.from(picked).map<AttachmentView>((file) => ({
      id: `picked-${crypto.randomUUID()}`,
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || "application/octet-stream",
      kind: "file",
      downloadUrl: "#",
      uploadedBy: DEMO_UPLOADER,
      createdAt: new Date().toISOString(),
    }));
    toast.success(t("meetingFilesAdded", { count: added.length }));
    setFiles((current) => [...current, ...added]);
  };
  const uploads = { items: [], add: addFiles, cancel: () => undefined, retry: () => undefined, remove: () => undefined };
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("meetingFilesEditable")}</p>
        <MeetingAttachmentsView
          attachments={files}
          editable
          uploads={uploads}
          onDelete={async (id) => {
            setFiles((current) => current.filter((file) => file.id !== id));
            return true;
          }}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("meetingFilesReadOnly")}</p>
        <MeetingAttachmentsView attachments={INITIAL_MEETING_FILES} editable={false} uploads={uploads} onDelete={async () => false} />
      </div>
    </div>
  );
}

/** Older meetings the list's "Load more" brings in (the real list pages 25 at a time from a cursor). */
const OLDER_MEETINGS: Meeting[] = [
  {
    id: "m0a",
    title: "Retro",
    dateLabel: "2026-12-05 · 16:00",
    attendees: ["Ana Novak", "Kenji Tanaka"],
    agendaTitle: "Sprint 23 retro",
    agenda: ["What went well", "What to change"],
    outcomes: [],
    actionItems: [],
  },
  {
    id: "m0b",
    title: "Backlog grooming",
    dateLabel: "2026-12-01 · 11:00",
    attendees: ["Rafi Sayed", "Ana Novak"],
    agendaTitle: "Backlog grooming",
    agenda: ["Re-rank the top ten"],
    outcomes: [],
    actionItems: [],
  },
];

/** One action item: a one-click "Create issue" until it has been created, then the new issue chip. */
function ActionItemRow({ item, onCreate }: { item: ActionItem; onCreate: (id: string) => void }) {
  const t = useTranslations("showcase.wikiExtra");
  return (
    <li className="flex min-h-8 flex-wrap items-center gap-2 py-1" data-slot="action-item-row">
      <span className="min-w-0 flex-1 text-sm">
        {item.label}
        {item.assignee || item.due ? (
          <span className="block text-xs text-muted-foreground">{[item.assignee, item.due].filter(Boolean).join(" · ")}</span>
        ) : null}
      </span>
      {item.createdKey ? (
        <>
          <Lozenge tone="done">{t("actionCreated")}</Lozenge>
          <IssueChip projectKey="ENG" number={Number(item.createdKey.replace("ENG-", ""))} title={item.label} category="todo" />
        </>
      ) : (
        <Button type="button" variant="secondary" size="sm" onClick={() => onCreate(item.id)}>
          {t("actionCreateIssue")}
        </Button>
      )}
    </li>
  );
}

/** Selected meeting: embedded agenda wiki page, outcomes, attendees and action items. */
function MeetingDetail({ meeting, onCreateActionItem }: { meeting: Meeting; onCreateActionItem: (id: string) => void }) {
  const t = useTranslations("showcase.wikiExtra");
  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-3" data-slot="meeting-detail">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold">{meeting.title}</p>
        <span className="text-xs text-muted-foreground">{meeting.dateLabel}</span>
        <span className="flex-1" />
        <span className="flex items-center gap-1">
          <span className="sr-only">{t("meetingAttendees")}</span>
          {meeting.attendees.map((name) => (
            <UserAvatar key={name} name={name} className="size-6" />
          ))}
        </span>
      </div>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("meetingAgenda")}</p>
        <div className="mt-1.5 rounded-md border border-border bg-background p-2">
          <p className="text-sm font-medium">{meeting.agendaTitle}</p>
          <ul className="mt-1 list-disc pl-5 text-sm text-muted-foreground">
            {meeting.agenda.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </div>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("meetingOutcomes")}</p>
        {meeting.outcomes.length > 0 ? (
          <ul className="mt-1 list-disc pl-5 text-sm">
            {meeting.outcomes.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">{t("meetingNoOutcomes")}</p>
        )}
      </div>
      <div>
        <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("meetingActionItems")}</p>
        <ul className="mt-1 divide-y divide-border">
          {meeting.actionItems.map((item) => (
            <ActionItemRow key={item.id} item={item} onCreate={onCreateActionItem} />
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Meeting list + create dialog + detail (roadmap P3, demos target wiki-demos-extra). */
export function MeetingsShowcase() {
  const t = useTranslations("showcase.wikiExtra");
  const [meetings, setMeetings] = React.useState<Meeting[]>(INITIAL_MEETINGS);
  const [selectedId, setSelectedId] = React.useState("m1");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [newTitle, setNewTitle] = React.useState("");
  const [newDate, setNewDate] = React.useState("");
  const [olderLoaded, setOlderLoaded] = React.useState(false);
  const [demoAttendees, setDemoAttendees] = React.useState<string[]>(["u1", "u2"]);
  const nextNumber = React.useRef(107);

  const selected = meetings.find((m) => m.id === selectedId) ?? meetings[0];
  const createActionItem = (itemId: string) => {
    const key = `ENG-${nextNumber.current}`;
    nextNumber.current += 1;
    setMeetings((current) =>
      current.map((meeting) =>
        meeting.id !== selected?.id
          ? meeting
          : { ...meeting, actionItems: meeting.actionItems.map((i) => (i.id === itemId ? { ...i, createdKey: key } : i)) },
      ),
    );
  };
  const createMeeting = () => {
    if (!newTitle.trim() || !newDate.trim()) return;
    const meeting: Meeting = {
      id: `m-${meetings.length + 1}`,
      title: newTitle.trim(),
      dateLabel: newDate.trim(),
      attendees: DEMO_PEOPLE.slice(0, 3).map((p) => p.name),
      agendaTitle: newTitle.trim(),
      agenda: [],
      outcomes: [],
      actionItems: [],
    };
    setMeetings((current) => [meeting, ...current]);
    setSelectedId(meeting.id);
    setNewTitle("");
    setNewDate("");
    setCreateOpen(false);
    toast.success(t("meetingCreated"));
  };

  return (
    <Section title={t("sectionMeetings")} nav={t("sectionMeetingsNav")} group="home">
      <div className="grid max-w-2xl gap-3">
        <div className="flex items-center gap-2">
          <span className="flex-1" />
          <Button type="button" variant="secondary" size="sm" onClick={() => setCreateOpen(true)}>
            {t("meetingsNew")}
          </Button>
        </div>
        <ul className="divide-y divide-border rounded-lg border border-border bg-card" data-slot="meeting-list">
          {meetings.map((meeting) => (
            <li key={meeting.id}>
              <button
                type="button"
                aria-current={meeting.id === selected?.id ? "true" : undefined}
                onClick={() => setSelectedId(meeting.id)}
                className="flex min-h-9 w-full items-center gap-2 px-3 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{meeting.title}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{meeting.dateLabel}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  <span className="sr-only">{t("meetingAttendees")}: </span>
                  {meeting.attendees.length}
                  {" · "}
                  <span className="sr-only">{t("meetingActionItems")}: </span>
                  {meeting.actionItems.length}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {olderLoaded ? null : (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                setMeetings((current) => [...current, ...OLDER_MEETINGS]);
                setOlderLoaded(true);
              }}
            >
              {t("meetingsLoadMore")}
            </Button>
          </div>
        )}
        {selected ? <MeetingDetail meeting={selected} onCreateActionItem={createActionItem} /> : null}
        <MeetingAttendeesCard members={DEMO_PEOPLE} selectedIds={demoAttendees} onChange={setDemoAttendees} className="max-w-xs" />
        <MeetingAttachmentsDemo />
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent data-slot="meeting-create-dialog">
            <DialogHeader>
              <DialogTitle>{t("meetingsNew")}</DialogTitle>
              <DialogDescription>{t("sectionMeetings")}</DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                createMeeting();
              }}
              className="flex flex-col gap-3"
            >
              <div className="grid gap-1.5">
                <Label htmlFor="meeting-title">{t("meetingTitle")}</Label>
                <Input id="meeting-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} required />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="meeting-date">{t("meetingDate")}</Label>
                <Input id="meeting-date" value={newDate} onChange={(e) => setNewDate(e.target.value)} required />
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                  {t("meetingCancel")}
                </Button>
                <Button type="submit" disabled={!newTitle.trim() || !newDate.trim()}>
                  {t("meetingCreate")}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </Section>
  );
}
