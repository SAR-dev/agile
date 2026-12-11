"use client";

import { AtSign } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { type ActivityEvent, ActivityLog, ActivityLogItem } from "@/components/issues/activity-log";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/issues/attachments";
import { CommentComposer } from "@/components/issues/comment-composer";
import { type CommentData, CommentItem } from "@/components/issues/comment-item";
import { Lightbox, type LightboxItem } from "@/components/issues/lightbox";
import { MentionPopover } from "@/components/issues/mention-popover";
import { Button } from "@/components/ui/button";
import { DEMO_PEOPLE } from "./demo-issue-data";
import { Section } from "./section";

const rafi = DEMO_PEOPLE[0];
const ana = DEMO_PEOPLE[1];
const kenji = DEMO_PEOPLE[2];

export const demoAttachments: Attachment[] = [
  { id: "a1", name: "login-flow.png", size: 184320, kind: "image", uploadedBy: rafi, uploadedAt: "3 days ago" },
  { id: "a2", name: "recovery-codes.pdf", size: 57344, kind: "file", uploadedBy: ana, uploadedAt: "yesterday" },
];
export const demoLightboxItems: LightboxItem[] = demoAttachments.map((item) => ({
  id: item.id,
  name: item.name,
  kind: item.kind,
  size: item.size,
}));

const demoComments: CommentData[] = [
  {
    id: "c1",
    author: rafi,
    body: "I can reproduce this on the staged build. The paste handler advances only one box, so the remaining digits are dropped.",
    createdAt: "2 hours ago",
    edited: true,
    reactions: [{ emoji: "👍", count: 2, reacted: true }],
    replies: [{ id: "r1", author: ana, body: "Good catch — I'll add a regression test with a six-digit paste.", createdAt: "1 hour ago" }],
  },
  {
    id: "c2",
    author: kenji,
    body: "This is superseded by the new recovery flow.",
    createdAt: "yesterday",
    deleted: true,
  },
];

const demoEvents: ActivityEvent[] = [
  { id: "e1", actor: rafi, action: "created this issue", at: "3 days ago", kind: "created" },
  { id: "e2", actor: ana, action: "changed status to", detail: "In progress", at: "yesterday", kind: "status" },
  { id: "e3", actor: kenji, action: "attached", detail: "login-flow.png", at: "2 hours ago", kind: "attachment" },
];

/** Remaining issue demos: discussion, history and attachments. */
export function IssuesShowcaseExtra() {
  const t = useTranslations("showcase.issuesExtra");
  return (
    <>
      <Section title={t("sectionComments")}>
        <div className="max-w-2xl">
          <CommentComposer
            onSubmit={(body) => toast.success(t("commentAdded"), { description: body.slice(0, 60) })}
            onAttach={(files) => toast.success(t("filesAttached", { count: files.length }))}
          />
          <div className="mt-3 flex flex-col">
            {demoComments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                onReply={(body) => toast.success(t("replyAdded"), { description: body.slice(0, 60) })}
                onEdit={() => toast.success(t("editComment"))}
                onDelete={() => toast.success(t("commentDeleted"))}
                onReact={(emoji) => toast.success(t("reacted", { emoji }))}
              />
            ))}
          </div>
          <MentionPopover onSelect={(user) => toast.success(t("mentioned", { name: user.name }))}>
            <Button type="button" variant="secondary" size="sm">
              <AtSign className="size-4" /> {t("mention")}
            </Button>
          </MentionPopover>
        </div>
      </Section>
      <Section title={t("sectionActivity")}>
        <div className="max-w-2xl">
          <ActivityLogItem event={demoEvents[0]} />
          <ActivityLog events={demoEvents} />
        </div>
      </Section>
      <Section title={t("sectionAttachments")}>
        <div className="flex max-w-2xl flex-col gap-3">
          <AttachmentDropzone onFiles={(files) => toast.success(t("filesQueued", { count: files.length }))} />
          <AttachmentGrid attachments={demoAttachments} onOpen={(item) => toast.success(t("preview", { name: item.name }))} />
          <div className="rounded-lg border border-border bg-card px-2">
            {demoAttachments.map((item) => (
              <AttachmentRow
                key={item.id}
                attachment={item}
                onOpen={() => toast.success(t("open", { name: item.name }))}
                onDownload={() => toast.success(t("download", { name: item.name }))}
                onDelete={() => toast.success(t("delete", { name: item.name }))}
              />
            ))}
          </div>
          <Lightbox
            items={demoLightboxItems}
            trigger={
              <Button type="button" variant="secondary" size="sm">
                {t("openPreview")}
              </Button>
            }
            onDownload={(item) => toast.success(t("download", { name: item.name }))}
          />
        </div>
      </Section>
    </>
  );
}
