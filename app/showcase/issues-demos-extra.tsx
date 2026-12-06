"use client";

import { AtSign } from "lucide-react";
import { toast } from "sonner";
import { type ActivityEvent, ActivityLog, ActivityLogItem } from "@/components/issues/activity-log";
import { type Attachment, AttachmentDropzone, AttachmentGrid, AttachmentRow } from "@/components/issues/attachments";
import { CommentComposer } from "@/components/issues/comment-composer";
import { type CommentData, CommentItem } from "@/components/issues/comment-item";
import { Lightbox, type LightboxItem } from "@/components/issues/lightbox";
import { MentionPopover } from "@/components/issues/mention-popover";
import { DEMO_PEOPLE } from "@/components/issues/pickers";
import { Button } from "@/components/ui/button";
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
  return (
    <>
      <Section title="Comments">
        <div className="max-w-2xl">
          <CommentComposer
            onSubmit={(body) => toast.success("Comment added", { description: body.slice(0, 60) })}
            onAttach={(files) => toast.success(`${files.length} file(s) attached`)}
          />
          <div className="mt-3 flex flex-col">
            {demoComments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                onReply={(body) => toast.success("Reply added", { description: body.slice(0, 60) })}
                onEdit={() => toast.success("Edit comment")}
                onDelete={() => toast.success("Comment deleted")}
                onReact={(emoji) => toast.success(`Reacted ${emoji}`)}
              />
            ))}
          </div>
          <MentionPopover onSelect={(user) => toast.success(`Mentioned ${user.name}`)}>
            <Button type="button" variant="secondary" size="sm">
              <AtSign className="size-4" /> Mention
            </Button>
          </MentionPopover>
        </div>
      </Section>
      <Section title="Activity">
        <div className="max-w-xl">
          <ActivityLogItem event={demoEvents[0]} />
          <ActivityLog events={demoEvents} />
        </div>
      </Section>
      <Section title="Attachments">
        <div className="flex max-w-2xl flex-col gap-3">
          <AttachmentDropzone onFiles={(files) => toast.success(`${files.length} file(s) queued`)} />
          <AttachmentGrid attachments={demoAttachments} onOpen={(item) => toast.success(`Preview ${item.name}`)} />
          <div className="rounded-lg border border-border bg-card px-2">
            {demoAttachments.map((item) => (
              <AttachmentRow
                key={item.id}
                attachment={item}
                onOpen={() => toast.success(`Open ${item.name}`)}
                onDownload={() => toast.success(`Download ${item.name}`)}
                onDelete={() => toast.success(`Delete ${item.name}`)}
              />
            ))}
          </div>
          <Lightbox
            items={demoLightboxItems}
            trigger={
              <Button type="button" variant="secondary" size="sm">
                Open preview
              </Button>
            }
            onDownload={(item) => toast.success(`Download ${item.name}`)}
          />
        </div>
      </Section>
    </>
  );
}
