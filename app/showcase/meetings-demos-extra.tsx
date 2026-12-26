"use client";

import { MoreHorizontal, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { MeetingAttachmentsView } from "@/components/meetings/meeting-attachments";
import { MeetingDetailHeader, MeetingDetailsAside } from "@/components/meetings/meeting-detail-parts";
import { TicketChip } from "@/components/tickets/ticket-chip";
import { Button } from "@/components/ui/button";
import { Lozenge } from "@/components/ui/lozenge";
import type { AttachmentView } from "@/lib/attachments/types";
import type { DemoActionItem, DemoMeeting } from "./meetings-demo-data";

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
export function MeetingAttachmentsDemo() {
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

/** One action item: a one-click "Create ticket" until it has been created, then the new ticket chip. */
function ActionItemRow({ item, onCreate }: { item: DemoActionItem; onCreate: (id: string) => void }) {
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
          <TicketChip projectKey="ENG" number={Number(item.createdKey.replace("ENG-", ""))} title={item.label} category="todo" />
        </>
      ) : (
        <Button type="button" variant="secondary" size="sm" onClick={() => onCreate(item.id)}>
          {t("actionCreateTicket")}
        </Button>
      )}
    </li>
  );
}

/** The reading view of a meeting, built from the real header and aside; the page's own sections are shown as plain text. */
export function MeetingDetail({ meeting, onCreateActionItem }: { meeting: DemoMeeting; onCreateActionItem: (id: string) => void }) {
  const t = useTranslations("showcase.wikiExtra");
  const tm = useTranslations("meetings");
  const section = "rounded-lg border border-border bg-card p-3";
  const title = "text-[11px] font-semibold tracking-wide text-muted-foreground uppercase";
  return (
    <div className="flex flex-col gap-5" data-slot="meeting-detail">
      <MeetingDetailHeader
        meeting={meeting}
        timeZone="UTC"
        actions={
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => toast(tm("editMeeting"))}>
              <Pencil className="size-4" aria-hidden="true" /> {tm("editMeeting")}
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={tm("moreActions")} onClick={() => toast(tm("moreActions"))}>
              <MoreHorizontal className="size-4" aria-hidden="true" />
            </Button>
          </>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="order-2 flex min-w-0 flex-col gap-4 lg:order-1">
          <section className={section}>
            <h3 className={title}>{t("meetingAgenda")}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{meeting.title}</p>
          </section>
          <section className={section}>
            <h3 className={title}>{t("meetingOutcomes")}</h3>
            {meeting.outcomes ? (
              <p className="mt-2 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{meeting.outcomes}</p>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">{t("meetingNoOutcomes")}</p>
            )}
          </section>
          <section className={section}>
            <h3 className={title}>{t("meetingActionItems")}</h3>
            <ul className="mt-1 divide-y divide-border">
              {meeting.actionItems.map((item) => (
                <ActionItemRow key={item.id} item={item} onCreate={onCreateActionItem} />
              ))}
            </ul>
          </section>
        </div>
        <div className="order-1 lg:order-2">
          <MeetingDetailsAside meeting={meeting} timeZone="UTC" />
        </div>
      </div>
    </div>
  );
}
